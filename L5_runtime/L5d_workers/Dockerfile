FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    unixodbc \
    unixodbc-dev \
    curl \
    gnupg \
    build-essential \
    cmake \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Install Microsoft ODBC Driver for SQL Server (apt-key is deprecated/removed)
RUN curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
      | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
    && echo "deb [arch=amd64,arm64 signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/debian/12/prod bookworm main" \
      > /etc/apt/sources.list.d/mssql-release.list \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y msodbcsql18 \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY pyproject.toml ./

# Install Python dependencies
RUN pip install --no-cache-dir -e .

# Build C++ extensions (if available)
# Note: C++ extensions are optional - Python fallback is available
RUN if [ -f "worker/cpp/setup.py" ]; then \
        pip install --no-cache-dir pybind11 && \
        python worker/cpp/setup.py build_ext --inplace || echo "C++ extensions build failed, using Python fallback"; \
    fi

# Copy application code
COPY worker/ ./worker/

# Set Python path
ENV PYTHONPATH=/app

# Run worker
CMD ["python", "-m", "worker"]

