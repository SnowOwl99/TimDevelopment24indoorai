"""L4b Loket API router — thin proxy for the Loket.nl REST API."""
import logging
import secrets
from typing import Optional
from urllib.parse import urlencode

import httpx
from pydantic import BaseModel

from fastapi import APIRouter, Body, Depends, HTTPException, Query

from app.clients.loket import LoketClient, get_loket_client
from app.core.config import settings
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/loket", tags=["loket"], dependencies=[Depends(require_internal_auth)])


def _require_client() -> LoketClient:
    client = get_loket_client()
    if client is None:
        raise HTTPException(status_code=503, detail="Loket integration not configured")
    return client


class ConceptEmployeeCreateRequest(BaseModel):
    employer_id: str
    payload: dict


class DocumentUploadRequest(BaseModel):
    concept_employee_id: str
    document_payload: dict


@router.get("/employers")
def list_employers(client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_employers()}
    except Exception as e:
        logger.exception("Failed to list Loket employers")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/payrolladministrations")
def list_payroll_administrations(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_payroll_administrations(employer_id)}
    except Exception as e:
        logger.exception("Failed to list payroll administrations for employer %s", employer_id)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/functions")
def list_functions(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_functions(employer_id)}
    except Exception as e:
        logger.exception("Failed to list functions for employer %s", employer_id)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/documenttemplates")
def list_document_templates(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_document_templates(employer_id)}
    except Exception as e:
        logger.exception("Failed to list document templates for employer %s", employer_id)
        raise HTTPException(status_code=502, detail=str(e))


@router.post("/employers/{employer_id}/conceptemployees")
def create_concept_employee(employer_id: str, payload: dict, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.create_concept_employee(employer_id, payload)}
    except Exception as e:
        logger.exception("Failed to create concept employee")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/conceptemployees/{concept_employee_id}")
def get_concept_employee(employer_id: str, concept_employee_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_concept_employee(employer_id, concept_employee_id)}
    except Exception as e:
        logger.exception("Failed to get concept employee")
        raise HTTPException(status_code=502, detail=str(e))


@router.put("/conceptemployees/{concept_employee_id}")
def update_concept_employee(concept_employee_id: str, payload: dict, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.update_concept_employee("", concept_employee_id, payload)}
    except Exception as e:
        logger.exception("Failed to update concept employee")
        raise HTTPException(status_code=502, detail=str(e))


@router.put("/conceptemployees/{concept_employee_id}/bsn")
def update_bsn(concept_employee_id: str, payload: dict, client: LoketClient = Depends(_require_client)):
    try:
        bsn = payload.get("citizenServiceNumber", "")
        return {"data": client.update_concept_employee_bsn("", concept_employee_id, bsn)}
    except Exception as e:
        logger.exception("Failed to update BSN")
        raise HTTPException(status_code=502, detail=str(e))


@router.post("/employers/{employer_id}/conceptemployees/{concept_employee_id}/invite")
def invite_concept_employee(employer_id: str, concept_employee_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.invite_concept_employee(employer_id, concept_employee_id)}
    except Exception as e:
        logger.exception("Failed to send concept employee invite")
        raise HTTPException(status_code=502, detail=str(e))


@router.post("/conceptemployees/{concept_employee_id}/documents")
def upload_document(concept_employee_id: str, payload: dict, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.upload_document(concept_employee_id, payload)}
    except Exception as e:
        logger.exception("Failed to upload document")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/conceptemployees/{concept_employee_id}/documents")
def list_documents(concept_employee_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.list_documents(concept_employee_id)}
    except Exception as e:
        logger.exception("Failed to list documents")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/conceptemployees/{concept_employee_id}/documents/{document_id}/download")
def download_document(concept_employee_id: str, document_id: str, client: LoketClient = Depends(_require_client)):
    from fastapi.responses import Response
    try:
        content = client.get_document(concept_employee_id, document_id)
        return Response(content=content, media_type="application/octet-stream")
    except Exception as e:
        logger.exception("Failed to download document")
        raise HTTPException(status_code=502, detail=str(e))


@router.post("/conceptemployees/{concept_employee_id}/documents/{document_id}/signature")
def initiate_signature(concept_employee_id: str, document_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.initiate_signature(concept_employee_id, document_id)}
    except Exception as e:
        logger.exception("Failed to initiate signature")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/conceptemployees/{concept_employee_id}/documents/{document_id}/signature")
def get_signature_status(concept_employee_id: str, document_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_signature_status(concept_employee_id, document_id)}
    except Exception as e:
        logger.exception("Failed to get signature status")
        raise HTTPException(status_code=502, detail=str(e))


@router.patch("/conceptemployees/{concept_employee_id}/convert")
def convert_to_employee(
    concept_employee_id: str,
    validate_only: bool = Query(default=False),
    client: LoketClient = Depends(_require_client),
):
    try:
        return {"data": client.convert_to_employee(concept_employee_id, validate_only=validate_only)}
    except Exception as e:
        logger.exception("Failed to convert concept employee")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/metadata")
def get_metadata(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_concept_employee_metadata(employer_id)}
    except Exception as e:
        logger.exception("Failed to get metadata")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/employees")
def list_employees(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_employees(employer_id)}
    except Exception as e:
        logger.exception("Failed to list employees")
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/employers/{employer_id}/employees/employments/comprehensive")
def get_employment_comprehensive(employer_id: str, client: LoketClient = Depends(_require_client)):
    try:
        return {"data": client.get_employment_comprehensive(employer_id)}
    except Exception as e:
        logger.exception("Failed to get employment comprehensive")
        raise HTTPException(status_code=502, detail=str(e))


class EndDatePayload(BaseModel):
    end_date: Optional[str] = None
    endDate: Optional[str] = None


@router.put("/employers/{employer_id}/employments/{employment_id}/end-date")
def set_employment_end_date(
    employer_id: str,
    employment_id: str,
    payload: EndDatePayload = Body(...),
    client: LoketClient = Depends(_require_client),
):
    """Set employment end date (termination). Payload: { end_date: 'YYYY-MM-DD' }."""
    try:
        end_date = payload.end_date or payload.endDate
        if not end_date:
            raise ValueError("end_date required")
        return {"data": client.update_employment_end_date(employer_id, employment_id, str(end_date))}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Failed to set employment end date")
        raise HTTPException(status_code=502, detail=str(e))


# ── OAuth Flow ──

@router.get("/oauth/status")
def oauth_status():
    """Return Loket OAuth connection status and authorize URL."""
    from app.services.oauth_token_manager.dev_store import DevFileTokenStore
    from app.services.oauth_token_manager.keyvault_store import KeyVaultTokenStore

    if settings.azure_key_vault_url:
        store = KeyVaultTokenStore(settings.azure_key_vault_url)
    else:
        store = DevFileTokenStore(settings.oauth_token_file)

    tokens = store.get_tokens("loket")
    has_refresh = bool(tokens and tokens.refresh_token)

    try:
        client_id, _ = store.get_client_credentials("loket")
        has_credentials = True
    except ValueError:
        client_id = ""
        has_credentials = False

    redirect_uri = settings.loket_redirect_uri
    has_redirect = bool(redirect_uri)

    authorize_url = None
    state = None
    if has_credentials and has_redirect:
        state = secrets.token_urlsafe(32)
        token_url = settings.loket_token_url or "https://oauth.loket.nl/token"
        auth_base = token_url.replace("/token", "")
        params = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "all",
            "state": state,
        }
        authorize_url = f"{auth_base}/authorize?{urlencode(params)}"

    return {
        "has_refresh_token": has_refresh,
        "has_client_credentials": has_credentials,
        "has_redirect_uri": has_redirect,
        "environment": settings.loket_environment,
        "api_base_url": settings.loket_api_base_url,
        "token_url": settings.loket_token_url,
        "redirect_uri": redirect_uri,
        "authorize_url": authorize_url,
        "state": state,
        "ready": has_refresh and has_credentials,
    }


class ExchangeCodeRequest(BaseModel):
    code: str
    state: Optional[str] = None


@router.post("/oauth/exchange-code")
def oauth_exchange_code(body: ExchangeCodeRequest):
    """Exchange an authorization code for access + refresh tokens and store them."""
    from app.services.oauth_token_manager import OAuthTokenManager
    from app.services.oauth_token_manager.dev_store import DevFileTokenStore
    from app.services.oauth_token_manager.keyvault_store import KeyVaultTokenStore

    if settings.azure_key_vault_url:
        store = KeyVaultTokenStore(settings.azure_key_vault_url)
    else:
        store = DevFileTokenStore(settings.oauth_token_file)

    try:
        client_id, client_secret = store.get_client_credentials("loket")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    token_url = settings.loket_token_url or "https://oauth.loket.nl/token"
    redirect_uri = settings.loket_redirect_uri

    try:
        resp = httpx.post(
            token_url,
            data={
                "grant_type": "authorization_code",
                "code": body.code,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "client_secret": client_secret,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=30.0,
        )
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPStatusError as e:
        logger.exception("Loket token exchange failed: %s", e.response.text)
        raise HTTPException(status_code=502, detail=f"Token exchange failed: {e.response.text}")
    except Exception as e:
        logger.exception("Loket token exchange error")
        raise HTTPException(status_code=502, detail=str(e))

    access_token = data.get("access_token", "")
    refresh_token = data.get("refresh_token", "")
    expires_in = data.get("expires_in", 3600)

    if not refresh_token:
        raise HTTPException(status_code=502, detail="Loket did not return a refresh token")

    manager = OAuthTokenManager(store=store, db_url=settings.app_database_url)
    manager.store_initial_tokens("loket", access_token, refresh_token, expires_in)
    manager.close()

    logger.info("Loket OAuth code exchanged successfully (expires_in=%d)", expires_in)
    return {
        "ok": True,
        "message": "Successfully connected to Loket",
        "expires_in": expires_in,
    }


@router.get("/health")
def health_check(client: LoketClient = Depends(_require_client)):
    ok = client.test_connection()
    return {"status": "ok" if ok else "error"}
