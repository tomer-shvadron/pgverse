# pgverse — Custom PostgreSQL image with all extensions
# Base: TimescaleDB (includes TimescaleDB + pg_stat_statements + contrib modules)
FROM timescale/timescaledb:latest-pg17 AS base

# ── Phase 1 extensions (Alpine packages) ──────────────────────────────
RUN apk add --no-cache \
    pgvector \
    pg_cron \
    pg_partman

# pgaudit — check exact package name in Alpine repos
RUN apk add --no-cache pgaudit || apk add --no-cache postgresql17-pgaudit || true

# ── pgmq (SQL-only version — no Rust toolchain needed) ───────────────
# Download the SQL-only release from Tembo
ARG PGMQ_VERSION=1.4.4
RUN apk add --no-cache curl \
    && mkdir -p /tmp/pgmq \
    && curl -fsSL "https://github.com/tembo-io/pgmq/releases/download/v${PGMQ_VERSION}/pgmq-${PGMQ_VERSION}.tar.gz" \
       -o /tmp/pgmq/pgmq.tar.gz \
    && cd /tmp/pgmq \
    && tar xzf pgmq.tar.gz \
    && if [ -d "pgmq-${PGMQ_VERSION}" ]; then cd "pgmq-${PGMQ_VERSION}"; fi \
    && cp -v sql/*.sql /usr/local/share/postgresql/extension/ 2>/dev/null || true \
    && cp -v *.sql /usr/local/share/postgresql/extension/ 2>/dev/null || true \
    && cp -v *.control /usr/local/share/postgresql/extension/ 2>/dev/null || true \
    && rm -rf /tmp/pgmq

# ── Apache AGE (build from source — C, lightweight) ──────────────────
ARG AGE_VERSION=1.5.0
RUN apk add --no-cache --virtual .build-deps \
        build-base \
        clang15 \
        llvm15 \
        flex \
        bison \
        perl \
        readline-dev \
        git \
    && git clone --branch "PG17/v${AGE_VERSION}-rc0" --depth 1 \
        https://github.com/apache/age.git /tmp/age \
    && cd /tmp/age \
    && make install \
    && rm -rf /tmp/age \
    && apk del .build-deps

# ── Custom postgresql.conf additions ──────────────────────────────────
# shared_preload_libraries must include all extensions that need it
RUN echo "shared_preload_libraries = 'timescaledb,pg_cron,pg_stat_statements,auto_explain'" >> /usr/local/share/postgresql/postgresql.conf.sample

# auto_explain config
RUN echo "" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "# auto_explain" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "auto_explain.log_min_duration = '500ms'" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "auto_explain.log_analyze = on" >> /usr/local/share/postgresql/postgresql.conf.sample

# pg_cron config
RUN echo "" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "# pg_cron" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "cron.database_name = 'pgverse'" >> /usr/local/share/postgresql/postgresql.conf.sample

# pgaudit config
RUN echo "" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "# pgaudit" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "pgaudit.log = 'write, ddl'" >> /usr/local/share/postgresql/postgresql.conf.sample

# pg_stat_statements
RUN echo "" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "# pg_stat_statements" >> /usr/local/share/postgresql/postgresql.conf.sample \
    && echo "pg_stat_statements.track = all" >> /usr/local/share/postgresql/postgresql.conf.sample

# ── Copy init scripts ────────────────────────────────────────────────
COPY init/ /docker-entrypoint-initdb.d/

# Note: pg_net and pg_jsonschema are deferred to Phase 2 (require Rust toolchain)
# ParadeDB pg_search is deferred to Phase 6
