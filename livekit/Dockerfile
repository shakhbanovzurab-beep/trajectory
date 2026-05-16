# LiveKit server with the Yandex managed-DB CA appended to the system trust
# store, so it can reach Yandex Managed Valkey over TLS (rediss). The base
# image is Alpine; Go reads /etc/ssl/certs/ca-certificates.crt for SystemCertPool.
FROM livekit/livekit-server:latest

COPY yandex-ca.pem /tmp/yandex-ca.pem
RUN cat /tmp/yandex-ca.pem >> /etc/ssl/certs/ca-certificates.crt && rm /tmp/yandex-ca.pem
