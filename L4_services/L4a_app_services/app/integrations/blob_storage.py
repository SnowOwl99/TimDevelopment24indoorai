"""
Azure Blob Storage integration for facilities ticket attachments (L5f).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterator, Optional
from urllib.parse import quote

try:
    from azure.core.exceptions import ResourceExistsError, ResourceNotFoundError
    from azure.storage.blob import (
        BlobSasPermissions,
        BlobServiceClient,
        ContentSettings,
        generate_blob_sas,
    )

    _AZURE_BLOB_AVAILABLE = True
except (ModuleNotFoundError, ImportError):
    ResourceExistsError = Exception  # type: ignore[assignment]
    ResourceNotFoundError = Exception  # type: ignore[assignment]
    BlobSasPermissions = None  # type: ignore[assignment]
    BlobServiceClient = None  # type: ignore[assignment]
    ContentSettings = None  # type: ignore[assignment]
    generate_blob_sas = None  # type: ignore[assignment]
    _AZURE_BLOB_AVAILABLE = False

from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass
class BlobDownloadResult:
    chunks: Iterator[bytes]
    status_code: int
    content_length: int
    content_type: str
    content_range: Optional[str] = None
    etag: Optional[str] = None
    last_modified: Optional[datetime] = None


class BlobRangeNotSatisfiableError(ValueError):
    def __init__(self, total_size: int):
        super().__init__("Requested range not satisfiable")
        self.total_size = max(0, int(total_size))


class BlobStorageService:
    """Service wrapper for uploading files and generating read-only SAS URLs."""

    def __init__(self, connection_string: str, container_name: str, sas_ttl_minutes: int = 10):
        if not _AZURE_BLOB_AVAILABLE:
            raise RuntimeError(
                "azure-storage-blob is not installed. Install dependencies to enable L5f attachment storage."
            )
        if not connection_string:
            raise ValueError("L5F_BLOB_CONNECTION_STRING is required")
        if not container_name:
            raise ValueError("L5F_BLOB_CONTAINER_FACILITIES is required for facilities ticket attachments")

        self.connection_string = connection_string
        self.container_name = container_name
        self.sas_ttl_minutes = max(1, int(sas_ttl_minutes))

        self.client = BlobServiceClient.from_connection_string(connection_string)
        self.container_client = self.client.get_container_client(container_name)
        self.account_name = self.client.account_name
        self.account_key = self._extract_account_key(connection_string)

        try:
            self.container_client.create_container()
            logger.info("Created L5f blob container: %s", container_name)
        except ResourceExistsError:
            pass

    @staticmethod
    def _extract_account_key(connection_string: str) -> Optional[str]:
        pieces = {}
        for part in connection_string.split(";"):
            if "=" not in part:
                continue
            key, value = part.split("=", 1)
            pieces[key.strip()] = value.strip()
        return pieces.get("AccountKey")

    def upload_bytes(
        self,
        blob_path: str,
        content: bytes,
        content_type: Optional[str] = None,
    ) -> str:
        blob_client = self.container_client.get_blob_client(blob_path)
        blob_client.upload_blob(
            content,
            overwrite=True,
            content_settings=ContentSettings(
                content_type=(content_type or "application/octet-stream"),
            ),
        )
        return blob_path

    @staticmethod
    def _resolve_total_size(properties: object) -> int:
        raw_size = (
            getattr(properties, "size", None)
            or getattr(properties, "blob_size", None)
            or getattr(properties, "content_length", None)
            or 0
        )
        try:
            return max(0, int(raw_size))
        except (TypeError, ValueError):
            return 0

    @staticmethod
    def _parse_range_header(
        range_header: Optional[str], total_size: int
    ) -> tuple[int, Optional[int], int, Optional[str], int]:
        """
        Parse single HTTP byte range.
        Returns: (offset, length, status_code, content_range, content_length)
        """
        if not range_header:
            return 0, None, 200, None, total_size

        value = range_header.strip()
        if not value.lower().startswith("bytes="):
            raise ValueError("Range header must start with 'bytes='")

        spec = value[6:].strip()
        if "," in spec:
            raise ValueError("Multiple byte ranges are not supported")
        if "-" not in spec:
            raise ValueError("Invalid Range header format")

        start_raw, end_raw = spec.split("-", 1)
        start_raw = start_raw.strip()
        end_raw = end_raw.strip()

        if total_size <= 0:
            raise BlobRangeNotSatisfiableError(total_size=0)

        if start_raw == "":
            # bytes=-N (suffix)
            try:
                suffix_len = int(end_raw)
            except ValueError as exc:
                raise ValueError("Invalid suffix length in Range header") from exc
            if suffix_len <= 0:
                raise ValueError("Suffix length must be > 0")
            suffix_len = min(suffix_len, total_size)
            start = total_size - suffix_len
            end = total_size - 1
        else:
            try:
                start = int(start_raw)
            except ValueError as exc:
                raise ValueError("Invalid start byte in Range header") from exc
            if start < 0:
                raise ValueError("Range start must be >= 0")
            if start >= total_size:
                raise BlobRangeNotSatisfiableError(total_size=total_size)

            if end_raw == "":
                end = total_size - 1
            else:
                try:
                    end = int(end_raw)
                except ValueError as exc:
                    raise ValueError("Invalid end byte in Range header") from exc
                if end < start:
                    raise ValueError("Range end must be >= start")
                end = min(end, total_size - 1)

        length = (end - start) + 1
        content_range = f"bytes {start}-{end}/{total_size}"
        return start, length, 206, content_range, length

    def download_stream(
        self,
        blob_path: str,
        range_header: Optional[str] = None,
    ) -> BlobDownloadResult:
        blob_client = self.container_client.get_blob_client(blob_path)
        try:
            properties = blob_client.get_blob_properties()
        except ResourceNotFoundError as exc:
            raise FileNotFoundError(f"Blob not found: {blob_path}") from exc

        total_size = self._resolve_total_size(properties)
        (
            offset,
            length,
            status_code,
            content_range,
            content_length,
        ) = self._parse_range_header(range_header, total_size)

        downloader = blob_client.download_blob(offset=offset, length=length)
        content_settings = getattr(properties, "content_settings", None)
        content_type = (
            getattr(content_settings, "content_type", None)
            or "application/octet-stream"
        )
        etag = getattr(properties, "etag", None)
        last_modified = getattr(properties, "last_modified", None)

        return BlobDownloadResult(
            chunks=downloader.chunks(),
            status_code=status_code,
            content_length=content_length,
            content_type=content_type,
            content_range=content_range,
            etag=etag,
            last_modified=last_modified,
        )

    def generate_read_sas_url(
        self,
        blob_path: str,
        content_disposition: Optional[str] = None,
        content_type: Optional[str] = None,
    ) -> Optional[str]:
        if not self.account_name or not self.account_key:
            return None

        expiry = datetime.now(timezone.utc) + timedelta(minutes=self.sas_ttl_minutes)
        kwargs: dict = dict(
            account_name=self.account_name,
            container_name=self.container_name,
            blob_name=blob_path,
            account_key=self.account_key,
            permission=BlobSasPermissions(read=True),
            expiry=expiry,
        )
        if content_disposition:
            kwargs["content_disposition"] = content_disposition
        if content_type:
            kwargs["content_type"] = content_type
        token = generate_blob_sas(**kwargs)
        encoded_path = quote(blob_path, safe="/")
        return f"{self.container_client.url}/{encoded_path}?{token}"

    def stage_block(self, blob_path: str, block_id: str, content: bytes) -> None:
        """
        Stage a block for chunked upload.
        
        Args:
            blob_path: Target blob path
            block_id: Base64-encoded block ID (must be <= 64 bytes when base64 decoded)
            content: Block content bytes
        """
        blob_client = self.container_client.get_blob_client(blob_path)
        blob_client.stage_block(block_id=block_id, data=content)

    def commit_block_list(
        self,
        blob_path: str,
        block_ids: list[str],
        content_type: Optional[str] = None,
    ) -> None:
        """
        Commit a list of staged blocks to create the final blob.
        
        Args:
            blob_path: Target blob path
            block_ids: List of base64-encoded block IDs in order
            content_type: Optional content type for the final blob
        """
        blob_client = self.container_client.get_blob_client(blob_path)
        blob_client.commit_block_list(
            block_list=block_ids,
            content_settings=ContentSettings(
                content_type=(content_type or "application/octet-stream"),
            ),
        )

    def delete_blob(self, blob_path: str) -> None:
        """
        Delete a blob.
        
        Args:
            blob_path: Blob path to delete
        """
        blob_client = self.container_client.get_blob_client(blob_path)
        try:
            blob_client.delete_blob()
        except ResourceNotFoundError:
            # Already deleted or doesn't exist - that's fine
            pass


_blob_storage_service: Optional[BlobStorageService] = None
_blob_storage_init_failed = False


def get_blob_storage_service(required: bool = False) -> Optional[BlobStorageService]:
    """
    Return singleton blob service for L5f facilities access.
    If required=True and storage is not configured, raises ValueError.
    """

    global _blob_storage_service, _blob_storage_init_failed

    if _blob_storage_service is not None:
        return _blob_storage_service
    if _blob_storage_init_failed:
        if required:
            raise RuntimeError("L5f blob storage is unavailable (initialization failed)")
        return None
    if not settings.l5f_blob_connection_string:
        if required:
            raise RuntimeError("L5f blob storage is not configured (missing L5F_BLOB_CONNECTION_STRING)")
        return None

    try:
        _blob_storage_service = BlobStorageService(
            connection_string=settings.l5f_blob_connection_string,
            container_name=settings.l5f_blob_container_facilities,
            sas_ttl_minutes=settings.l5f_blob_sas_ttl_minutes,
        )
        return _blob_storage_service
    except Exception:
        logger.exception("Failed to initialize L5f blob storage client")
        _blob_storage_init_failed = True
        if required:
            raise RuntimeError("L5f blob storage is unavailable (initialization failed)")
        return None


_invoices_blob_service: Optional[BlobStorageService] = None
_invoices_blob_init_failed = False


def get_invoices_blob_storage_service(required: bool = False) -> Optional[BlobStorageService]:
    """Return singleton blob service for the invoices container."""

    global _invoices_blob_service, _invoices_blob_init_failed

    if _invoices_blob_service is not None:
        return _invoices_blob_service
    if _invoices_blob_init_failed:
        if required:
            raise RuntimeError("Invoices blob storage is unavailable (initialization failed)")
        return None
    if not settings.l5f_blob_connection_string:
        if required:
            raise RuntimeError("Invoices blob storage is not configured (missing L5F_BLOB_CONNECTION_STRING)")
        return None

    try:
        _invoices_blob_service = BlobStorageService(
            connection_string=settings.l5f_blob_connection_string,
            container_name=settings.l5f_blob_container_invoices,
            sas_ttl_minutes=settings.l5f_blob_sas_ttl_minutes,
        )
        return _invoices_blob_service
    except Exception:
        logger.exception("Failed to initialize invoices blob storage client")
        _invoices_blob_init_failed = True
        if required:
            raise RuntimeError("Invoices blob storage is unavailable (initialization failed)")
        return None


_brands_blob_service: Optional[BlobStorageService] = None
_brands_blob_init_failed = False


def get_brands_blob_storage_service(required: bool = False) -> Optional[BlobStorageService]:
    """Return singleton blob service for the brands container."""

    global _brands_blob_service, _brands_blob_init_failed

    if _brands_blob_service is not None:
        return _brands_blob_service
    if _brands_blob_init_failed:
        if required:
            raise RuntimeError("Brands blob storage is unavailable (initialization failed)")
        return None
    if not settings.l5f_blob_connection_string:
        if required:
            raise RuntimeError("Brands blob storage is not configured (missing L5F_BLOB_CONNECTION_STRING)")
        return None

    try:
        _brands_blob_service = BlobStorageService(
            connection_string=settings.l5f_blob_connection_string,
            container_name=settings.l5f_blob_container_brands,
            sas_ttl_minutes=settings.l5f_blob_sas_ttl_minutes,
        )
        return _brands_blob_service
    except Exception:
        logger.exception("Failed to initialize brands blob storage client")
        _brands_blob_init_failed = True
        if required:
            raise RuntimeError("Brands blob storage is unavailable (initialization failed)")
        return None
