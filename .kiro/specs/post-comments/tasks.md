# Implementation Plan: Post Comments Feature

## Overview

This plan implements a commenting system for posts in the social media application. The implementation follows the existing serverless architecture with three Lambda functions (createComment, getComments, deleteComment), DynamoDB storage using the existing CommentsTable with GSI, and React frontend components. The tasks build incrementally, starting with backend API endpoints, then frontend components, and finally integration and testing.

## Tasks

- [x] 1. Set up backend Lambda functions and API routes
  - [x] 1.1 Create createComment Lambda function
    - Implement handler in `backend/src/functions/posts/createComment.js`
    - Add input validation for comment content (non-empty, max 500 chars, trimmed)
    - Verify post exists before creating comment
    - Generate UUID for comment ID
    - Store comment in CommentsTable with all required fields
    - Atomically increment commentsCount on PostsTable
    - Return created comment object with 201 status
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.5, 6.1, 6.2, 6.5, 7.1, 7.2_

  - [x] 1.2 Write unit tests for createComment
    - Test valid comment creation
    - Test empty content rejection
    - Test content exceeding 500 characters rejection
    - Test post not found error handling
    - Test comment count increment
    - _Requirements: 2.1, 2.2, 2.4, 9.1, 9.2_

  - [x] 1.3 Create getComments Lambda function
    - Implement handler in `backend/src/functions/posts/getComments.js`
    - Query CommentsTable using postId-createdAt-index GSI
    - Support pagination with limit (default 20, max 100) and nextToken parameters
    - Fetch user profile data for each comment author from UsersTable
    - Return comments sorted by createdAt ascending (oldest first)
    - Encode lastEvaluatedKey as nextToken for pagination
    - Handle invalid pagination tokens gracefully
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 9.5, 10.4_

  - [x] 1.4 Write unit tests for getComments
    - Test retrieving comments for existing post
    - Test empty result for post with no comments
    - Test pagination with limit parameter
    - Test pagination token encoding/decoding
    - Test chronological ordering
    - _Requirements: 3.1, 3.2, 3.4, 4.1, 4.2, 4.3_

  - [x] 1.5 Create deleteComment Lambda function
    - Implement handler in `backend/src/functions/posts/deleteComment.js`
    - Fetch comment to verify existence
    - Verify authenticated user is comment owner (authorization check)
    - Verify comment belongs to specified post
    - Delete comment from CommentsTable
    - Atomically decrement commentsCount on PostsTable (ensure never negative)
    - Return success message with 200 status
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.3, 7.1, 7.4_

  - [x] 1.6 Write unit tests for deleteComment
    - Test successful deletion by comment owner
    - Test authorization failure for non-owner
    - Test comment not found error handling
    - Test comment count decrement
    - Test post ID mismatch error
    - _Requirements: 5.3, 5.4, 6.3, 9.2, 9.3_

- [x] 2. Checkpoint - Ensure backend tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Update infrastructure to wire Lambda functions to API Gateway
  - [x] 3.1 Add Lambda function definitions to CDK stack
    - Define createComment Lambda in `infrastructure/lib/app-stack.ts`
    - Define getComments Lambda in `infrastructure/lib/app-stack.ts`
    - Define deleteComment Lambda in `infrastructure/lib/app-stack.ts`
    - Configure environment variables (COMMENTS_TABLE, POSTS_TABLE, USERS_TABLE)
    - Grant DynamoDB permissions (read/write for CommentsTable, update for PostsTable, read for UsersTable)
    - Reference zip files in `backend/dist/lambda-packages/`
    - _Requirements: 7.2, 7.3_

  - [x] 3.2 Add API Gateway routes for comment endpoints
    - Add POST /posts/{postId}/comments route to createComment Lambda
    - Add GET /posts/{postId}/comments route to getComments Lambda
    - Add DELETE /posts/{postId}/comments/{commentId} route to deleteComment Lambda
    - Configure Cognito authorizer for all routes
    - Enable CORS for all routes
    - _Requirements: 6.1, 6.4_

- [x] 4. Implement frontend API service methods
  - [x] 4.1 Add comment API methods to api.ts
    - Create `getComments(postId, token, options)` method with pagination support
    - Create `createComment(postId, content, token)` method
    - Create `deleteComment(postId, commentId, token)` method
    - Add proper error handling with handleResponse utility
    - Include Authorization header with JWT token
    - _Requirements: 6.1, 9.1, 9.2, 9.3, 9.4_

- [x] 5. Implement frontend React components
  - [x] 5.1 Create CommentItem component
    - Create `frontend/src/components/CommentItem.tsx`
    - Display comment content, author display name, and timestamp
    - Show delete button only for comments owned by current user
    - Implement delete confirmation and onDelete callback
    - Handle loading state during deletion
    - Apply styling consistent with design system
    - _Requirements: 8.3, 8.4, 8.5_

  - [x] 5.2 Create CommentSection component
    - Create `frontend/src/components/CommentSection.tsx`
    - Display list of CommentItem components
    - Implement comment input form with textarea
    - Handle comment submission with optimistic UI update
    - Support "Load More" button for pagination
    - Display loading and error states
    - Update local state after create/delete operations
    - Validate input on client side (non-empty, max 500 chars)
    - _Requirements: 8.1, 8.2, 8.3, 2.1, 2.2, 4.1, 4.2_

  - [x] 5.3 Integrate CommentSection into Post components
    - Add CommentSection to PostCard or Feed page components
    - Pass postId and initialCommentsCount as props
    - Ensure proper authentication context is available
    - _Requirements: 8.1_

- [x] 6. Add TypeScript type definitions
  - [x] 6.1 Define Comment and CommentWithUser types
    - Create or update `frontend/src/types/comment.ts`
    - Define Comment interface with all fields (id, postId, userId, content, createdAt, updatedAt)
    - Define CommentWithUser interface extending Comment with user object
    - Export types for use in components and API service
    - _Requirements: 1.2, 3.3_

- [x] 7. Checkpoint - Test end-to-end comment flow
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement error handling and edge cases
  - [x] 8.1 Add comprehensive error handling to Lambda functions
    - Handle DynamoDB operation failures with proper error responses
    - Log errors for monitoring and debugging
    - Return appropriate HTTP status codes (400, 403, 404, 500)
    - Include descriptive error messages in responses
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x] 8.2 Add error handling to frontend components
    - Display user-friendly error messages in CommentSection
    - Handle network failures with retry option
    - Show validation errors inline in comment form
    - Handle edge case where user data is missing
    - _Requirements: 9.1, 9.4, 9.5_

- [x] 9. Add security measures
  - [x] 9.1 Implement input sanitization
    - Sanitize comment content to prevent XSS attacks in frontend
    - Validate all path parameters in Lambda functions
    - Validate query string parameters (limit, nextToken)
    - _Requirements: 11.1, 11.4_

  - [x] 9.2 Add rate limiting considerations
    - Document rate limiting strategy in Lambda functions
    - Consider per-user throttling for comment creation
    - _Requirements: 11.3_

- [x] 10. Final checkpoint and integration verification
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- The CommentsTable already exists in DynamoDB with the required schema (PK: id, GSI: postId-createdAt-index)
- All Lambda functions use the existing `withAuth` middleware for authentication
- Frontend components follow the design system defined in DESIGN_LANGUAGE.md
- Backend functions are JavaScript (not TypeScript) following existing patterns
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation throughout implementation
