FROM node:24-alpine AS client-builder

WORKDIR /app/client

RUN corepack enable pnpm

COPY client/package.json client/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY client/ ./
# Keep the two steps of client/package.json's build separate so a new
# revision alone only invalidates the bundle containing the build label.
RUN pnpm exec tsc --noEmit
ARG WEBSCAPE_BUILD_REVISION
RUN WEBSCAPE_BUILD_REVISION="$WEBSCAPE_BUILD_REVISION" pnpm exec vite build

FROM golang:1.25.2-alpine AS server-builder

WORKDIR /app

RUN apk add --no-cache git

COPY go.mod go.sum ./
RUN go mod download

COPY main.go ./
COPY server/ ./server/

RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o main .

FROM alpine:3.22.1

LABEL org.opencontainers.image.source="https://github.com/dazkins/webscape" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

WORKDIR /app
RUN apk add --no-cache ca-certificates && adduser -D -s /bin/sh appuser \
    && mkdir client && chown appuser:appuser /app /app/client

COPY --chown=appuser:appuser --from=server-builder /app/main ./main
COPY --chown=appuser:appuser --from=client-builder /app/client/dist ./client/dist
COPY --chown=appuser:appuser config.json ./config.json
COPY --chown=appuser:appuser game-project/ ./game-project/
COPY --chown=appuser:appuser LICENSE THIRD_PARTY_LICENSES.txt ./

USER appuser

EXPOSE 8080

ENTRYPOINT ["./main"]
