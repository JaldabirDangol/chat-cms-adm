# Common tasks. Run from apps/api. Environment comes from .env (copy .env.example);
# there is no dotenv library, so targets source it into the shell.
TEST_DB ?= postgres://lqz:lqz@localhost:5434/lqz?sslmode=disable
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
SQLC ?= $(shell command -v sqlc 2>/dev/null || echo $(HOME)/go/bin/sqlc)

.PHONY: run build test vet fmt sqlc db-up docker seed-quiet seed-demo

# Start the API with variables from .env (falls back to .env.example).
run:
	@set -a; if [ -f .env ]; then . ./.env; else echo "no .env, using .env.example"; . ./.env.example; fi; set +a; \
		go run ./cmd/api

# DEV ONLY: add fake customers who haven't written for 3-95 days (Quiet players, outreach).
seed-quiet:
	@set -a; if [ -f .env ]; then . ./.env; else . ./.env.example; fi; set +a; \
		psql "$$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f scripts/seed-quiet-players.sql

# TEST DATA: demo team + customers with chats, cashouts and payout tags (all @demo.example.com).
seed-demo:
	@set -a; if [ -f .env ]; then . ./.env; else . ./.env.example; fi; set +a; \
		psql "$$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f scripts/seed-demo.sql

build:
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=$(VERSION)" -o bin/api ./cmd/api

# Integration tests use per-test schemas in the compose database (start it with `make db-up`).
test:
	TEST_DATABASE_URL="$(TEST_DB)" go test -race -count=1 ./...

vet:
	go vet ./...
	@test -z "$$(gofmt -l .)" || (gofmt -l .; echo "gofmt needed"; exit 1)

fmt:
	gofmt -w .

# Regenerate internal/db/sqlc from internal/db/queries/*.sql and the migrations.
# Install: go install github.com/sqlc-dev/sqlc/cmd/sqlc@latest
sqlc:
	$(SQLC) generate

# PostgreSQL 17 on localhost:5434 (compose.yaml at the repo root).
db-up:
	cd ../.. && docker compose up -d --wait db

docker:
	docker build --build-arg VERSION=$(VERSION) -t lqz-api:$(VERSION) -t lqz-api:latest -f Dockerfile ../..
