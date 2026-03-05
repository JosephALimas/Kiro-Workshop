# Project Structure

## Monorepo Organization

```
/
├── frontend/          # React application
├── backend/           # Lambda functions
├── infrastructure/    # AWS CDK infrastructure
├── package.json       # Root workspace configuration
└── DESIGN_LANGUAGE.md # UI/UX design system
```

## Frontend Structure

```
frontend/
├── src/
│   ├── components/    # Reusable UI components
│   ├── contexts/      # React contexts (AuthContext)
│   ├── pages/         # Route-level page components
│   ├── services/      # API client and external services
│   ├── types/         # TypeScript type definitions
│   ├── App.tsx        # Main app component with routing
│   ├── main.tsx       # Application entry point
│   ├── App.css        # Global styles
│   └── index.css      # Base styles and CSS variables
├── playwright.config.ts
├── vite.config.ts
└── .env               # Environment variables (not in git)
```

### Frontend Conventions

- Pages: Route-level components (Login, Register, Feed, Profile, CreatePost)
- Components: Reusable UI elements (ErrorBoundary, ApiUrlDisplay)
- Services: API communication layer (`api.ts`)
- Types: Shared TypeScript interfaces (User, Post)
- Routing: React Router with protected routes
- Auth: Context-based authentication state management

## Backend Structure

```
backend/
├── src/
│   ├── functions/
│   │   ├── auth/          # Authentication handlers
│   │   │   ├── login.js
│   │   │   └── register.js
│   │   ├── users/         # User management handlers
│   │   │   ├── getProfile.js
│   │   │   ├── updateProfile.js
│   │   │   ├── followUser.js
│   │   │   ├── unfollowUser.js
│   │   │   └── checkFollowing.js
│   │   ├── posts/         # Post management handlers
│   │   │   ├── createPost.js
│   │   │   ├── getPosts.js
│   │   │   └── likePost.js
│   │   └── monitoring/    # Observability functions
│   │       └── emitCustomMetrics.js
│   └── common/
│       └── middleware.js  # Shared middleware
├── scripts/               # Deployment scripts
└── dist/                  # Build output (generated)
```

### Backend Conventions

- Each Lambda function is a separate file with a `handler` export
- Functions organized by domain (auth, users, posts, monitoring)
- Common utilities in `common/` directory
- Environment variables for table names and service IDs
- JavaScript (not TypeScript) for Lambda functions

## Infrastructure Structure

```
infrastructure/
├── lib/
│   └── app-stack.ts   # Main CDK stack definition
├── bin/               # CDK app entry point
└── cdk.json           # CDK configuration
```

### Infrastructure Conventions

- Single stack (`AppStack`) defines all resources
- Resources: Cognito, DynamoDB tables, Lambda functions, API Gateway, S3, CloudFront
- Lambda functions reference zip files in `backend/dist/lambda-packages/`
- Outputs: API URL and Cognito IDs for frontend configuration
- Removal policies set to DESTROY for development

## DynamoDB Tables

- `UsersTable` - User profiles (PK: id, GSI: username)
- `PostsTable` - Posts (PK: id, GSI: userId-createdAt)
- `LikesTable` - Post likes (PK: userId, SK: postId, GSI: postId)
- `CommentsTable` - Post comments (PK: id, GSI: postId-createdAt)
- `FollowsTable` - User follows (PK: followerId, SK: followeeId, GSI: followeeId-followerId)

## API Routes

```
/auth/register          POST   - User registration
/auth/login             POST   - User login
/users/{userId}         GET    - Get user profile
/users/{userId}         PUT    - Update user profile
/users/{userId}/follow  POST   - Follow user
/users/{userId}/unfollow POST  - Unfollow user
/users/{userId}/following GET  - Check if following
/users/{userId}/posts   GET    - Get user's posts
/posts                  GET    - Get all posts (feed)
/posts                  POST   - Create new post
/posts/{postId}/like    POST   - Like/unlike post
```

## Design System

`DESIGN_LANGUAGE.md` contains comprehensive UI/UX guidelines:
- Color system (purple theme with CSS variables)
- Typography (system fonts, type scale)
- Spacing system (4px base unit)
- Component specifications (buttons, cards, forms)
- Responsive breakpoints (mobile-first)
- Accessibility considerations

## File Naming Conventions

- React components: PascalCase (e.g., `CreatePost.tsx`)
- Lambda functions: camelCase (e.g., `createPost.js`)
- Types: camelCase files (e.g., `post.ts`)
- CSS: kebab-case or component name (e.g., `App.css`)
- Infrastructure: kebab-case (e.g., `app-stack.ts`)
