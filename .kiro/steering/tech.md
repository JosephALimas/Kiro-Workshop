# Technology Stack

## Build System

Yarn workspaces monorepo with three packages: frontend, backend, infrastructure

## Frontend Stack

- React 18 with TypeScript
- Vite (build tool and dev server)
- React Router for navigation
- ESLint for linting
- Playwright for E2E testing

## Backend Stack

- Node.js 22.x runtime (AWS Lambda)
- AWS SDK v3 (Cognito, DynamoDB)
- JavaScript (not TypeScript)

## Infrastructure

- AWS CDK v2 with TypeScript
- CloudFormation for deployment
- AWS services: Lambda, API Gateway, DynamoDB, Cognito, S3, CloudFront

## Key Libraries

- `uuid` for ID generation
- `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` for database operations
- `@aws-sdk/client-cognito-identity-provider` for auth

## Common Commands

### Development
```bash
# Start frontend dev server
yarn start:frontend

# Start backend locally (if applicable)
yarn start:backend
```

### Building
```bash
# Build frontend
yarn build:frontend

# Build backend (copies src to dist, removes .ts files)
yarn build:backend

# Build infrastructure
yarn workspace infrastructure build
```

### Deployment
```bash
# Deploy infrastructure only
yarn deploy:infra

# Deploy frontend only
yarn deploy:frontend

# Invalidate CloudFront cache
yarn invalidate:cdn

# Full deployment (backend + infra + frontend + CDN invalidation)
yarn deploy
```

### Testing
```bash
# Frontend E2E tests
yarn workspace frontend test:e2e
yarn workspace frontend test:e2e:ui
yarn workspace frontend test:e2e:headed
```

### Infrastructure
```bash
# CDK commands
yarn workspace infrastructure cdk deploy
yarn workspace infrastructure cdk diff
```

## Lambda Packaging

Backend functions are packaged individually as zip files in `backend/dist/lambda-packages/` directory. Each Lambda function gets its own package with dependencies.

## Environment Configuration

Frontend uses `.env` file with Vite environment variables:
- `VITE_API_URL` - API Gateway endpoint
- `VITE_USER_POOL_ID` - Cognito User Pool ID
- `VITE_USER_POOL_CLIENT_ID` - Cognito Client ID
- `VITE_IDENTITY_POOL_ID` - Cognito Identity Pool ID

These values are output by CDK deployment.
