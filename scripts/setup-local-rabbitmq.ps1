$ErrorActionPreference = "Stop"

$envFile = Join-Path $PSScriptRoot "..\.env"
if (-not (Test-Path $envFile)) {
  Write-Error "Missing Backend/.env file at $envFile"
  exit 1
}

$envMap = @{}
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z0-9_]+)=(.*)$') {
    $envMap[$Matches[1]] = $Matches[2]
  }
}

$rmqUrl = $envMap["RABBITMQ_URL"]
if (-not $rmqUrl -or $rmqUrl -notmatch '^amqp://([^:]+):([^@]+)@') {
  Write-Error "RABBITMQ_URL in .env is missing or invalid"
  exit 1
}

$rmqUser = [System.Uri]::UnescapeDataString($Matches[1])
$rmqPass = [System.Uri]::UnescapeDataString($Matches[2])

$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCmd) {
  Write-Error "Docker CLI is not installed or not in PATH. Install & start Docker Desktop first."
  exit 1
}

docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Error "Docker daemon is not running. Start Docker Desktop (Linux container engine) and retry."
  exit 1
}

$existing = docker ps -a --filter "name=^shopixo-rabbitmq$" --format "{{.Names}}|{{.Status}}"
if ($existing) {
  Write-Host "Found existing container: $existing"
  if ($existing -notmatch '\|Up ') {
    docker start shopixo-rabbitmq | Out-Null
  }
} else {
  $busyPorts = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(5672, 15672) }
  if ($busyPorts) {
    Write-Error "Port 5672 or 15672 is already in use on this host."
    exit 1
  }

  docker run -d `
    --name shopixo-rabbitmq `
    --hostname shopixo-rabbit `
    --restart unless-stopped `
    -p 127.0.0.1:5672:5672 `
    -p 127.0.0.1:15672:15672 `
    -e "RABBITMQ_DEFAULT_USER=$rmqUser" `
    -e "RABBITMQ_DEFAULT_PASS=$rmqPass" `
    -e "RABBITMQ_DEFAULT_VHOST=shopixo" `
    -v shopixo_rabbitmq_data:/var/lib/rabbitmq `
    rabbitmq:4-management | Out-Null
}

Write-Host "Waiting for RabbitMQ health..."
for ($i = 0; $i -lt 20; $i++) {
  docker exec shopixo-rabbitmq rabbitmq-diagnostics -q ping *> $null
  if ($LASTEXITCODE -eq 0) {
    Write-Host "shopixo-rabbitmq is UP and healthy!"
    docker ps --filter "name=shopixo-rabbitmq"
    exit 0
  }
  Start-Sleep -Seconds 2
}

Write-Error "shopixo-rabbitmq did not respond to ping in time."
exit 1
