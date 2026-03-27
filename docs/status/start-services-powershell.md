# Starting Services - PowerShell Commands

## PowerShell-Compatible Commands

PowerShell doesn't support `&&` for chaining commands. Use `;` or run commands in separate terminals.

### Option 1: Separate Terminals (Recommended)

Open 5 separate PowerShell terminals and run one command in each:

**Terminal 1: L3 Gateway**
```powershell
cd L3_gateway
npm run dev
```

**Terminal 2: L4a App Services**
```powershell
cd L4_services\L4a_app_services
python -m uvicorn app.main:app --reload --port 8000
```

**Terminal 3: L4b Data Access**
```powershell
cd L4_services\L4b_data_access
python -m uvicorn app.main:app --reload --port 8001
```

**Terminal 4: L5d Workers**
```powershell
cd L5_runtime\L5d_workers
python -m worker
```

**Terminal 5: L5e Scheduler**
```powershell
cd L5_runtime\L5e_scheduler
python -m scheduler
```

### Option 2: Using Semicolon (Single Line)

You can chain commands with `;` in PowerShell:

```powershell
cd L4_services\L4b_data_access; python -m uvicorn app.main:app --reload --port 8001
```

### Option 3: PowerShell Script

Create a `start-services.ps1` file:

```powershell
# Start L3 Gateway
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd L3_gateway; npm run dev"

# Start L4a App Services
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd L4_services\L4a_app_services; python -m uvicorn app.main:app --reload --port 8000"

# Start L4b Data Access
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd L4_services\L4b_data_access; python -m uvicorn app.main:app --reload --port 8001"

# Start L5d Workers
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd L5_runtime\L5d_workers; python -m worker"

# Start L5e Scheduler
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd L5_runtime\L5e_scheduler; python -m scheduler"

Write-Host "All services started in separate windows"
```

Then run:
```powershell
.\start-services.ps1
```

