# Development image for the Wordle data analysis and website.
# Python (numpy) runs the analysis; Node runs the Vite site.
FROM node:22-bookworm-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/venv

WORKDIR /workspace

# Install dependencies first so they are cached between code changes.
COPY analysis/requirements.txt analysis/requirements.txt
RUN pip install --no-cache-dir -r analysis/requirements.txt

COPY site/package.json site/package-lock.json site/
RUN cd site && npm ci

COPY . .

EXPOSE 5173 4173
CMD ["bash"]
