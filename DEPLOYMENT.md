# InnerVoice - Deployment Guide

## Proposed Hosting Architecture

    Browser
       |
     HTTPS
       |
    Node.js / Express Web Service
       |
    MySQL Database
       |
    Optional external AI and email services

## Proposed Render Configuration

- Service type: Web Service
- Runtime: Node.js
- Root directory: Repository root
- Build command: cd INNERVOICE/backend && npm ci --omit=dev
- Start command: cd INNERVOICE/backend && npm start
- Health check path: /
- NODE_ENV: production
- ALLOW_DEV_OTP_BYPASS: false

Keep the repository root available because the Express
server serves frontend files from outside the backend
directory.

## Runtime

The local application was tested using Node.js 24.18.0.
Review and test the latest supported security-patched
Node.js 24 release before production deployment.

## Environment Variables

Configure the required values from backend/.env.example
in the hosting dashboard.

Review db.js to confirm the exact database variables and
TLS requirements.

Keep JWT_SECRET, database credentials, email passwords
and AI API keys outside the Git repository.

Set allowed origins to the actual deployment origin.

Use a separate production database. Never upload the
local development database containing personal data.

## Pre-Deployment Checklist

- [x] Basic production security audit
- [x] Production npm dependency audit
- [x] Gitignore protection tests
- [x] Local functional testing
- [ ] Review all files before first Git commit
- [ ] Scan untracked source files for secrets
- [ ] Complete account isolation testing
- [ ] Verify cloud database and TLS configuration
- [ ] Review database schema and migrations
- [ ] Verify real OTP delivery
- [ ] Verify production compression
- [ ] Review privacy policy and data retention
- [ ] Complete staging environment tests
- [ ] Verify production HTTPS and security headers
- [ ] Approve public deployment

Do not deploy with real user data until the outstanding
security and privacy requirements are addressed.
