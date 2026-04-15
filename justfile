# Default recipe
default:
    @just --list

# Install all dependencies (backend + frontend)
prepare:
    cd backend && uv sync
    cd frontend && npm install

# Install backend dependencies only
install:
    cd backend && uv sync

# Run the FastAPI backend server
backend:
    cd backend && uv run python -m agui_client_demo.main

# Run the Vite frontend dev server
frontend:
    cd frontend && npm run dev

# Run backend + frontend concurrently
dev:
    just backend & just frontend & wait

# Run linter
lint:
    cd backend && uv run ruff check

# Run linter with auto-fix
lint-fix:
    cd backend && uv run ruff check --fix

# Check formatting
format-check:
    cd backend && uv run ruff format --check

# Fix formatting
format:
    cd backend && uv run ruff format

# Run all checks (lint + format)
check: lint format-check

# Fix all issues (lint + format)
fix: lint-fix format

# Run Playwright E2E tests (backend + frontend must be running)
test:
    cd frontend && npx playwright test

# Install Playwright browsers
test-install:
    cd frontend && npx playwright install chromium
