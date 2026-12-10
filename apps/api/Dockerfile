# syntax=docker/dockerfile:1
# Chat API (Go). Build from the repo root, like apps/web and apps/admin:
#   docker build -f apps/api/Dockerfile -t lqz-api .
# Dokploy: build path apps/api, Dockerfile "Dockerfile", Docker context "." (= repo root).
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
COPY apps/api/cmd ./cmd
COPY apps/api/internal ./internal
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/api ./cmd/api
RUN mkdir -p /out/data/uploads

# Static binary on distroless: no shell, no package manager, non-root (uid 65532).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /api
# STORAGE=disk keeps attachments here: mount a persistent volume on /data (or use STORAGE=spaces).
COPY --from=build --chown=65532:65532 /out/data /data
ENV ADDR=:8080 LOG_FORMAT=json UPLOAD_DIR=/data/uploads
VOLUME /data
EXPOSE 8080
USER nonroot:nonroot
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["/api", "healthcheck"]
ENTRYPOINT ["/api"]
