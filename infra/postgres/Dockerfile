# pgverse — Custom PostgreSQL image with all extensions
# Base: TimescaleDB (includes TimescaleDB + pg_stat_statements + contrib modules)
FROM timescale/timescaledb:latest-pg17 AS base

# ── pgvector (Alpine package installs to the correct /usr/local paths) ─
RUN apk add --no-cache postgresql-pgvector

# ── Build dependencies shared by all source-built extensions ──────────
# clang19 needed because the base PG was compiled with JIT (clang-19)
RUN apk add --no-cache --virtual .ext-build-deps \
        build-base \
        openssl-dev \
        krb5-dev \
        clang19 \
        llvm19 \
        flex \
        bison \
        perl \
        readline-dev \
        cmake \
        git

# ── pg_cron (build from source — Alpine pkg targets wrong PG path) ───
ARG PG_CRON_VERSION=v1.6.7
RUN git clone --branch "${PG_CRON_VERSION}" --depth 1 \
        https://github.com/citusdata/pg_cron.git /tmp/pg_cron \
    && cd /tmp/pg_cron \
    && make install \
    && rm -rf /tmp/pg_cron

# ── pg_partman (build from source — Alpine pkg targets wrong PG path) ─
ARG PG_PARTMAN_VERSION=v5.2.4
RUN git clone --branch "${PG_PARTMAN_VERSION}" --depth 1 \
        https://github.com/pgpartman/pg_partman.git /tmp/pg_partman \
    && cd /tmp/pg_partman \
    && make install \
    && rm -rf /tmp/pg_partman

# ── pgaudit (build from source — not in Alpine repos for PG17) ───────
ARG PGAUDIT_VERSION=17.1
RUN git clone --branch "${PGAUDIT_VERSION}" --depth 1 \
        https://github.com/pgaudit/pgaudit.git /tmp/pgaudit \
    && cd /tmp/pgaudit \
    && make install USE_PGXS=1 \
    && rm -rf /tmp/pgaudit

# ── pgmq (SQL-only install — downloaded for use by init scripts) ─────
RUN git clone --depth 1 \
        https://github.com/tembo-io/pgmq.git /tmp/pgmq \
    && mkdir -p /pgmq \
    && cp /tmp/pgmq/pgmq-extension/sql/pgmq.sql /pgmq/pgmq.sql \
    && rm -rf /tmp/pgmq

# ── Apache AGE (build from source — C, lightweight) ──────────────────
ARG AGE_VERSION=1.7.0
RUN git clone --branch "PG17/v${AGE_VERSION}-rc0" --depth 1 \
        https://github.com/apache/age.git /tmp/age \
    && cd /tmp/age \
    && make install \
    && rm -rf /tmp/age

# ── Clean up build dependencies ──────────────────────────────────────
RUN apk del .ext-build-deps

# ── Custom postgresql.conf additions ──────────────────────────────────
# shared_preload_libraries must include all extensions that need it
RUN echo "shared_preload_libraries = 'timescaledb,pg_cron,pgaudit,pg_stat_statements,auto_explain'" >> /usr/local/share/postgresql/postgresql.conf.sample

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
