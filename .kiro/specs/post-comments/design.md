# Design Document: Post Comments Feature

## Overview

The post comments feature enables users to add text-based comments to posts in their feed, fostering conversation and engagement. This feature integrates with the existing serverless architecture using AWS Lambda functions, DynamoDB for storage, and React for the frontend UI. The CommentsTable already exists in the database with the schema (PK: id, GSI: postId-createdAt), allowing efficient retrieval of comments sorted by creation time. The implementation follows existing patterns for authentication, API design, and error handling established in the codebase.

## Architecture

The commenting system follows a three-tier serverless architecture with clear separation of concerns:

```mermaid
graph TD
    A[React Frontend] -->|HTTPS| B[API Gateway]
    B -->|Invoke| C[Lambda: createComment]
    B -->|Invoke| D[Lambda: getComments]
    B -->|Invoke| E[Lambda: deleteComment]
    C -->|Write| F[DynamoDB: CommentsTable]
    D -->|Query GSI| F
    E -->|Delete| F
    C -->|Update commentsCount| G[DynamoDB: PostsTable]
    E -->|Update commentsCount| G
    H[Cognito] -->|Authenticate| B
    B -->|Verify Token| C
    B -->|Verify Token| D
    B -->|Verify Token| E
```

## Main Algorithm/Workflow

### Comment Creation Flow

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant APIGateway
    participant Lambda
    participant DynamoDB
    participant PostsTable
    
    User->>Frontend: Submit comment text
    Frontend->>APIGateway: POST /posts/{postId}/comments
    APIGateway->>Lambda: Invoke createComment
    Lambda->>Lambda: Validate input
    Lambda->>DynamoDB: Check post exists
    DynamoDB-->>Lambda: Post data
    Lambda->>DynamoDB: PutItem (comment)
    Lambda->>PostsTable: UpdateItem (increment commentsCount)
    PostsTable-->>Lambda: Updated post
    Lambda-->>APIGateway: 201 Created
    APIGateway-->>Frontend: Comment object
    Frontend->>Frontend: Update UI
    Frontend-->>User: Display new comment
```

### Comment Retrieval Flow

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant APIGateway
    participant Lambda
    participant DynamoDB
    
    User->>Frontend: View post
    Frontend->>APIGateway: GET /posts/{postId}/comments
    APIGateway->>Lambda: Invoke getComments
    Lambda->>DynamoDB: Query GSI (postId-createdAt)
    DynamoDB-->>Lambda: Comments list
    Lambda->>Lambda: Fetch user data for each comment
    Lambda-->>APIGateway: 200 OK
    APIGateway-->>Frontend: Comments array
    Frontend-->>User: Display comments
```

## Components and Interfaces

### Backend Components

#### Component 1: createComment Lambda Function

**Purpose**: Creates a new comment on a post and updates the post's comment count

**Interface**:
```javascript
// Lambda handler signature
exports.handler = withAuth(async (event) => {
  // event.pathParameters.postId: string
  // event.body: { content: string }
  // event.user: { id: string, username: string }
  // Returns: { statusCode: 201, body: { message: string, comment: Comment } }
});
```

**Responsibilities**:
- Validate comment content (non-empty, max 500 characters)
- Verify post exists before creating comment
- Generate unique comment ID using UUID
- Store comment in CommentsTable
- Atomically increment commentsCount on PostsTable
- Return created comment with user information

#### Component 2: getComments Lambda Function

**Purpose**: Retrieves paginated comments for a specific post

**Interface**:
```javascript
// Lambda handler signature
exports.handler = withAuth(async (event) => {
  // event.pathParameters.postId: string
  // event.queryStringParameters: { limit?: number, nextToken?: string }
  // Returns: { statusCode: 200, body: { comments: Comment[], nextToken: string | null } }
});
```

**Responsibilities**:
- Query CommentsTable using postId-createdAt GSI
- Support pagination with limit and nextToken
- Fetch user profile data for each comment author
- Return comments sorted by creation time (oldest first)
- Handle pagination tokens securely

#### Component 3: deleteComment Lambda Function

**Purpose**: Deletes a comment and updates the post's comment count

**Interface**:
```javascript
// Lambda handler signature
exports.handler = withAuth(async (event) => {
  // event.pathParameters: { postId: string, commentId: string }
  // event.user: { id: string }
  // Returns: { statusCode: 200, body: { message: string } }
});
```

**Responsibilities**:
- Verify comment exists and belongs to authenticated user
- Delete comment from CommentsTable
- Atomically decrement commentsCount on PostsTable
- Return success confirmation

### Frontend Components

#### Component 4: CommentSection React Component

**Purpose**: Displays comments list and comment input form for a post

**Interface**:
```typescript
interface CommentSectionProps {
  postId: string;
  initialCommentsCount: number;
}

const CommentSection: React.FC<CommentSectionProps> = ({ postId, initialCommentsCount }) => {
  // Component implementation
};
```

**Responsibilities**:
- Display list of comments with user information
- Provide comment input form
- Handle comment submission
- Support pagination (load more comments)
- Update local state after comment creation/deletion
- Display loading and error states

#### Component 5: CommentItem React Component

**Purpose**: Renders a single comment with user info and delete option

**Interface**:
```typescript
interface CommentItemProps {
  comment: Comment;
  currentUserId: string;
  onDelete: (commentId: string) => Promise<void>;
}

const CommentItem: React.FC<CommentItemProps> = ({ comment, currentUserId, onDelete }) => {
  // Component implementation
};
```

**Responsibilities**:
- Display comment content and metadata
- Show author's display name and timestamp
- Provide delete button for comment owner
- Handle delete confirmation

## Data Models

### Model 1: Comment

```typescript
interface Comment {
  id: string;              // UUID, Primary Key
  postId: string;          // Foreign key to PostsTable
  userId: string;          // Foreign key to UsersTable (author)
  content: string;         // Comment text content
  createdAt: string;       // ISO 8601 timestamp
  updatedAt: string;       // ISO 8601 timestamp
}
```

**Validation Rules**:
- `id`: Must be valid UUID v4
- `postId`: Must reference existing post
- `userId`: Must reference existing user
- `content`: Non-empty string, max 500 characters, trimmed
- `createdAt`: Valid ISO 8601 timestamp
- `updatedAt`: Valid ISO 8601 timestamp

**DynamoDB Schema**:
- Primary Key: `id` (String)
- GSI: `postId-createdAt-index`
  - Partition Key: `postId` (String)
  - Sort Key: `createdAt` (String)

### Model 2: CommentWithUser

```typescript
interface CommentWithUser extends Comment {
  user?: {
    id: string;
    username: string;
    displayName: string;
  };
}
```

**Validation Rules**:
- Inherits all Comment validation rules
- `user`: Optional object populated by joining with UsersTable
- `user.displayName`: Used for display in UI

## Key Functions with Formal Specifications

### Function 1: createComment()

```javascript
async function createComment(postId, userId, content)
```

**Preconditions:**
- `postId` is non-null and references an existing post in PostsTable
- `userId` is non-null and references an authenticated user
- `content` is non-empty string after trimming
- `content.length` ≤ 500 characters

**Postconditions:**
- New comment record exists in CommentsTable with unique `id`
- `comment.postId` equals input `postId`
- `comment.userId` equals input `userId`
- `comment.content` equals trimmed input `content`
- `comment.createdAt` and `comment.updatedAt` are set to current timestamp
- PostsTable record for `postId` has `commentsCount` incremented by 1
- Returns created comment object

**Loop Invariants:** N/A (no loops in main logic)

### Function 2: getComments()

```javascript
async function getComments(postId, limit, nextToken)
```

**Preconditions:**
- `postId` is non-null string
- `limit` is positive integer (default: 20, max: 100)
- `nextToken` is null or valid pagination token from previous response

**Postconditions:**
- Returns array of comments where each `comment.postId` equals input `postId`
- Comments are sorted by `createdAt` in ascending order (oldest first)
- Array length ≤ `limit`
- If more comments exist, `nextToken` is non-null
- Each comment includes populated `user` object with author information
- No mutations to database state

**Loop Invariants:**
- For user data fetching loop: All previously fetched user objects are valid and non-null

### Function 3: deleteComment()

```javascript
async function deleteComment(commentId, userId)
```

**Preconditions:**
- `commentId` is non-null and references an existing comment
- `userId` is non-null and equals `comment.userId` (authorization check)
- Comment exists in CommentsTable

**Postconditions:**
- Comment with `id` = `commentId` no longer exists in CommentsTable
- PostsTable record for `comment.postId` has `commentsCount` decremented by 1
- `commentsCount` never goes below 0
- Returns success confirmation

**Loop Invariants:** N/A (no loops in main logic)

### Function 4: validateCommentContent()

```javascript
function validateCommentContent(content)
```

**Preconditions:**
- `content` parameter is provided (may be null/undefined/empty)

**Postconditions:**
- Returns boolean indicating validity
- `true` if and only if:
  - `content` is non-null and non-undefined
  - Trimmed `content` is non-empty
  - `content.length` ≤ 500 characters
- No side effects on input parameter

**Loop Invariants:** N/A (no loops)

## Algorithmic Pseudocode

### Main Comment Creation Algorithm

```pascal
ALGORITHM createCommentWorkflow(postId, userId, content, authToken)
INPUT: postId (string), userId (string), content (string), authToken (string)
OUTPUT: result of type CommentResult

BEGIN
  // Step 1: Validate authentication
  ASSERT authToken IS valid AND authToken.userId = userId
  
  // Step 2: Validate input
  trimmedContent ← TRIM(content)
  ASSERT validateCommentContent(trimmedContent) = true
  
  // Step 3: Verify post exists
  post ← getPostById(postId)
  IF post = NULL THEN
    RETURN Error("Post not found", 404)
  END IF
  
  // Step 4: Create comment record
  commentId ← generateUUID()
  timestamp ← getCurrentISOTimestamp()
  
  comment ← {
    id: commentId,
    postId: postId,
    userId: userId,
    content: trimmedContent,
    createdAt: timestamp,
    updatedAt: timestamp
  }
  
  // Step 5: Store comment in database
  putItemResult ← CommentsTable.putItem(comment)
  ASSERT putItemResult.success = true
  
  // Step 6: Increment post comment count atomically
  updateResult ← PostsTable.updateItem(
    key: postId,
    expression: "SET commentsCount = if_not_exists(commentsCount, 0) + 1",
    returnValues: "ALL_NEW"
  )
  ASSERT updateResult.success = true
  
  // Step 7: Return created comment
  RETURN Success(comment, 201)
END
```

**Preconditions:**
- authToken is valid JWT token
- postId references existing post
- content is non-empty after trimming
- content length ≤ 500 characters

**Postconditions:**
- Comment exists in CommentsTable
- Post's commentsCount is incremented by exactly 1
- Returned comment object matches stored data

**Loop Invariants:** N/A

### Comment Retrieval Algorithm

```pascal
ALGORITHM getCommentsWorkflow(postId, limit, nextToken)
INPUT: postId (string), limit (integer), nextToken (string or null)
OUTPUT: result of type CommentsListResult

BEGIN
  // Step 1: Validate inputs
  ASSERT postId IS NOT NULL
  ASSERT limit > 0 AND limit ≤ 100
  
  // Step 2: Parse pagination token
  exclusiveStartKey ← NULL
  IF nextToken IS NOT NULL THEN
    TRY
      decodedToken ← decodeURIComponent(nextToken)
      exclusiveStartKey ← JSON.parse(decodedToken)
    CATCH error
      exclusiveStartKey ← NULL
    END TRY
  END IF
  
  // Step 3: Query comments using GSI
  queryParams ← {
    indexName: "postId-createdAt-index",
    keyCondition: "postId = :postId",
    expressionValues: { ":postId": postId },
    scanIndexForward: true,  // Ascending order (oldest first)
    limit: limit
  }
  
  IF exclusiveStartKey IS NOT NULL THEN
    queryParams.exclusiveStartKey ← exclusiveStartKey
  END IF
  
  queryResult ← CommentsTable.query(queryParams)
  comments ← queryResult.items
  lastEvaluatedKey ← queryResult.lastEvaluatedKey
  
  // Step 4: Fetch user data for each comment
  commentsWithUsers ← []
  FOR each comment IN comments DO
    ASSERT comment.userId IS NOT NULL
    
    TRY
      userData ← UsersTable.getItem(comment.userId)
      commentWithUser ← {
        ...comment,
        user: {
          id: userData.id,
          username: userData.username,
          displayName: userData.displayName
        }
      }
      commentsWithUsers.append(commentWithUser)
    CATCH error
      // If user fetch fails, include comment without user data
      commentsWithUsers.append(comment)
    END TRY
  END FOR
  
  // Step 5: Encode next token
  encodedNextToken ← NULL
  IF lastEvaluatedKey IS NOT NULL THEN
    TRY
      encodedNextToken ← encodeURIComponent(JSON.stringify(lastEvaluatedKey))
    CATCH error
      encodedNextToken ← NULL
    END TRY
  END IF
  
  // Step 6: Return results
  RETURN Success({
    comments: commentsWithUsers,
    nextToken: encodedNextToken
  }, 200)
END
```

**Preconditions:**
- postId is valid string
- limit is positive integer within bounds
- nextToken is null or valid pagination token

**Postconditions:**
- Returns comments array sorted by createdAt ascending
- Array length ≤ limit
- Each comment has user data populated (if available)
- nextToken is null if no more comments exist
- No database mutations

**Loop Invariants:**
- All previously processed comments have valid structure
- commentsWithUsers array maintains chronological order

### Comment Deletion Algorithm

```pascal
ALGORITHM deleteCommentWorkflow(postId, commentId, userId)
INPUT: postId (string), commentId (string), userId (string)
OUTPUT: result of type DeleteResult

BEGIN
  // Step 1: Fetch comment to verify existence and ownership
  comment ← CommentsTable.getItem(commentId)
  
  IF comment = NULL THEN
    RETURN Error("Comment not found", 404)
  END IF
  
  // Step 2: Verify authorization
  IF comment.userId ≠ userId THEN
    RETURN Error("Unauthorized: You can only delete your own comments", 403)
  END IF
  
  // Step 3: Verify comment belongs to specified post
  IF comment.postId ≠ postId THEN
    RETURN Error("Comment does not belong to this post", 400)
  END IF
  
  // Step 4: Delete comment from database
  deleteResult ← CommentsTable.deleteItem(commentId)
  ASSERT deleteResult.success = true
  
  // Step 5: Decrement post comment count atomically
  updateResult ← PostsTable.updateItem(
    key: postId,
    expression: "SET commentsCount = if_not_exists(commentsCount, 1) - 1",
    conditionExpression: "commentsCount > 0",
    returnValues: "ALL_NEW"
  )
  ASSERT updateResult.success = true
  
  // Step 6: Return success
  RETURN Success("Comment deleted successfully", 200)
END
```

**Preconditions:**
- commentId references existing comment
- userId matches comment.userId (authorization)
- comment.postId matches postId parameter

**Postconditions:**
- Comment no longer exists in CommentsTable
- Post's commentsCount is decremented by exactly 1
- commentsCount never becomes negative

**Loop Invariants:** N/A

### Input Validation Algorithm

```pascal
ALGORITHM validateCommentContent(content)
INPUT: content (any type)
OUTPUT: isValid (boolean)

BEGIN
  // Check for null/undefined
  IF content = NULL OR content = undefined THEN
    RETURN false
  END IF
  
  // Check type
  IF typeof(content) ≠ "string" THEN
    RETURN false
  END IF
  
  // Trim and check emptiness
  trimmedContent ← TRIM(content)
  IF trimmedContent = "" THEN
    RETURN false
  END IF
  
  // Check length constraint
  IF LENGTH(trimmedContent) > 500 THEN
    RETURN false
  END IF
  
  // All validations passed
  RETURN true
END
```

**Preconditions:**
- content parameter is provided (may be any type)

**Postconditions:**
- Returns boolean value
- true if and only if content is valid non-empty string ≤ 500 characters
- No side effects

**Loop Invariants:** N/A

## Example Usage

### Backend: Creating a Comment

```javascript
// Example 1: Successful comment creation
const event = {
  pathParameters: { postId: "post-123" },
  body: JSON.stringify({ content: "Great post!" }),
  user: { id: "user-456", username: "alice" }
};

const result = await createCommentHandler(event);
// Returns: {
//   statusCode: 201,
//   body: {
//     message: "Comment created successfully",
//     comment: {
//       id: "comment-789",
//       postId: "post-123",
//       userId: "user-456",
//       content: "Great post!",
//       createdAt: "2024-01-15T10:30:00.000Z",
//       updatedAt: "2024-01-15T10:30:00.000Z"
//     }
//   }
// }
```

### Backend: Retrieving Comments

```javascript
// Example 2: Get comments for a post
const event = {
  pathParameters: { postId: "post-123" },
  queryStringParameters: { limit: "10" }
};

const result = await getCommentsHandler(event);
// Returns: {
//   statusCode: 200,
//   body: {
//     comments: [
//       {
//         id: "comment-789",
//         postId: "post-123",
//         userId: "user-456",
//         content: "Great post!",
//         createdAt: "2024-01-15T10:30:00.000Z",
//         user: {
//           id: "user-456",
//           username: "alice",
//           displayName: "Alice Smith"
//         }
//       }
//     ],
//     nextToken: null
//   }
// }
```

### Frontend: Comment Section Component

```typescript
// Example 3: Using CommentSection component
import { CommentSection } from '../components/CommentSection';

function PostCard({ post }) {
  return (
    <div className="post-card">
      <div className="post-content">{post.content}</div>
      <div className="post-footer">
        <span>{post.likesCount} Likes</span>
        <span>{post.commentsCount} Comments</span>
      </div>
      <CommentSection 
        postId={post.id} 
        initialCommentsCount={post.commentsCount}
      />
    </div>
  );
}
```

### Frontend: API Integration

```typescript
// Example 4: API service methods
export const commentsApi = {
  getComments: async (postId: string, token: string, options = {}) => {
    const { limit = 20, nextToken } = options;
    let url = `${API_URL}/posts/${postId}/comments?limit=${limit}`;
    if (nextToken) url += `&nextToken=${nextToken}`;
    
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return handleResponse(response);
  },
  
  createComment: async (postId: string, content: string, token: string) => {
    const response = await fetch(`${API_URL}/posts/${postId}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ content })
    });
    return handleResponse(response);
  },
  
  deleteComment: async (postId: string, commentId: string, token: string) => {
    const response = await fetch(
      `${API_URL}/posts/${postId}/comments/${commentId}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }
    );
    return handleResponse(response);
  }
};
```

## Correctness Properties

### Universal Quantification Statements

1. **Comment Ownership Integrity**
   - ∀ comment ∈ CommentsTable: comment.userId ∈ UsersTable.id
   - Every comment must reference a valid user

2. **Post Reference Integrity**
   - ∀ comment ∈ CommentsTable: comment.postId ∈ PostsTable.id
   - Every comment must reference an existing post

3. **Comment Count Consistency**
   - ∀ post ∈ PostsTable: post.commentsCount = |{c ∈ CommentsTable : c.postId = post.id}|
   - A post's comment count must equal the actual number of comments

4. **Content Validation**
   - ∀ comment ∈ CommentsTable: 0 < length(trim(comment.content)) ≤ 500
   - All comments must have non-empty content within length limits

5. **Timestamp Ordering**
   - ∀ comment ∈ CommentsTable: comment.createdAt ≤ comment.updatedAt
   - Creation timestamp must not be after update timestamp

6. **Authorization Enforcement**
   - ∀ deleteComment(commentId, userId): comment.userId = userId ∨ operation fails
   - Only comment authors can delete their comments

7. **Pagination Consistency**
   - ∀ getComments(postId, limit, token): |result.comments| ≤ limit
   - Returned comments never exceed requested limit

8. **Chronological Ordering**
   - ∀ i, j where 0 ≤ i < j < |comments|: comments[i].createdAt ≤ comments[j].createdAt
   - Comments are always returned in chronological order

## Error Handling

### Error Scenario 1: Invalid Comment Content

**Condition**: User submits empty comment or content exceeding 500 characters
**Response**: Return 400 Bad Request with descriptive error message
**Recovery**: Frontend displays validation error, user can correct and resubmit

### Error Scenario 2: Post Not Found

**Condition**: User attempts to comment on non-existent post
**Response**: Return 404 Not Found with "Post not found" message
**Recovery**: Frontend displays error, prevents further comment attempts on invalid post

### Error Scenario 3: Unauthorized Comment Deletion

**Condition**: User attempts to delete another user's comment
**Response**: Return 403 Forbidden with "Unauthorized" message
**Recovery**: Frontend hides delete button for comments not owned by current user

### Error Scenario 4: Database Operation Failure

**Condition**: DynamoDB operation fails (network, throttling, etc.)
**Response**: Return 500 Internal Server Error with generic error message
**Recovery**: Frontend displays retry option, logs error for monitoring

### Error Scenario 5: User Data Fetch Failure

**Condition**: Unable to fetch user profile for comment author
**Response**: Include comment without user data, log warning
**Recovery**: Frontend displays comment with fallback "Unknown User" label

### Error Scenario 6: Invalid Pagination Token

**Condition**: Malformed or expired nextToken provided
**Response**: Ignore token, return first page of results
**Recovery**: Frontend handles gracefully, starts pagination from beginning

## Testing Strategy

### Unit Testing Approach

Test each Lambda function independently with mocked DynamoDB clients:

1. **createComment Tests**
   - Valid comment creation with all required fields
   - Empty content validation failure
   - Content exceeding 500 characters validation failure
   - Post not found error handling
   - Comment count increment verification
   - UUID generation uniqueness

2. **getComments Tests**
   - Retrieve comments for existing post
   - Empty result for post with no comments
   - Pagination with limit parameter
   - Pagination token encoding/decoding
   - User data population for each comment
   - Chronological ordering verification

3. **deleteComment Tests**
   - Successful deletion by comment owner
   - Authorization failure for non-owner
   - Comment not found error handling
   - Comment count decrement verification
   - Post ID mismatch error handling

4. **Validation Tests**
   - validateCommentContent with various inputs
   - Null, undefined, empty string handling
   - Whitespace-only content rejection
   - Boundary testing at 500 character limit

### Property-Based Testing Approach

Use property-based testing to verify invariants across random inputs:

**Property Test Library**: fast-check (for JavaScript/TypeScript)

**Key Properties to Test**:

1. **Idempotent Comment Count**
   - Property: Creating N comments then deleting N comments results in original count
   - Generator: Random number of create/delete operations
   - Assertion: Final commentsCount equals initial count

2. **Content Length Invariant**
   - Property: All stored comments have content length ≤ 500
   - Generator: Random strings of varying lengths
   - Assertion: Only valid-length comments are stored

3. **Pagination Completeness**
   - Property: Paginating through all comments returns complete set
   - Generator: Random number of comments (1-100)
   - Assertion: Sum of paginated results equals total comment count

4. **Chronological Ordering**
   - Property: Comments are always returned in createdAt order
   - Generator: Random timestamps for comment creation
   - Assertion: Result array is sorted by createdAt ascending

### Integration Testing Approach

Test end-to-end workflows with actual AWS services (using test environment):

1. **Comment Lifecycle Test**
   - Create post → Add comment → Retrieve comments → Delete comment
   - Verify comment count updates correctly at each step
   - Verify comment appears in retrieval and disappears after deletion

2. **Multi-User Comment Test**
   - Multiple users comment on same post
   - Verify all comments are retrievable
   - Verify each user can only delete their own comments

3. **Pagination Integration Test**
   - Create 50 comments on a post
   - Paginate with limit=10
   - Verify all 50 comments are retrievable across pages
   - Verify no duplicates or missing comments

4. **Frontend Integration Test** (Playwright)
   - User logs in → Views post → Adds comment → Sees comment appear
   - User deletes own comment → Verifies comment disappears
   - User views another user's comment → Delete button not visible

## Performance Considerations

### Database Query Optimization

- Use GSI (postId-createdAt-index) for efficient comment retrieval
- Partition comments by postId to avoid hot partitions
- Limit query results to prevent large response payloads (default 20, max 100)

### Caching Strategy

- Consider caching comment counts in PostsTable (already implemented)
- Frontend can cache comments locally to reduce API calls
- Use pagination tokens to maintain consistent view during browsing

### Scalability Considerations

- DynamoDB auto-scaling handles increased comment volume
- Lambda concurrency scales automatically with request load
- API Gateway throttling prevents abuse (configure rate limits)

### Performance Targets

- Comment creation: < 500ms p99 latency
- Comment retrieval: < 300ms p99 latency for 20 comments
- Comment deletion: < 400ms p99 latency
- Frontend render: < 100ms for comment list update

## Security Considerations

### Authentication & Authorization

- All endpoints require valid JWT token from Cognito
- Comment deletion restricted to comment author only
- User ID extracted from authenticated token, not request body

### Input Validation

- Sanitize comment content to prevent XSS attacks
- Enforce strict content length limits (500 characters)
- Validate all path parameters and query strings
- Trim whitespace to prevent padding attacks

### Data Privacy

- Comments are public within the application
- No PII should be included in comment content
- User profile data fetched only for display purposes

### Rate Limiting

- API Gateway throttling to prevent spam
- Consider per-user rate limits for comment creation
- Monitor for abuse patterns (rapid comment creation/deletion)

### SQL Injection Prevention

- DynamoDB NoSQL prevents traditional SQL injection
- Use parameterized queries with expression attribute values
- Never concatenate user input into query strings

## Dependencies

### Backend Dependencies

- `@aws-sdk/client-dynamodb` (v3.x) - DynamoDB client
- `@aws-sdk/lib-dynamodb` (v3.x) - DynamoDB document client
- `uuid` (v9.x) - UUID generation for comment IDs
- Existing `withAuth` middleware for authentication

### Frontend Dependencies

- `react` (v18.x) - UI framework
- `react-router-dom` (v6.x) - Routing (for user profile links)
- Existing `api.ts` service layer
- Existing `AuthContext` for authentication state

### Infrastructure Dependencies

- AWS Lambda (Node.js 22.x runtime)
- AWS API Gateway (REST API)
- AWS DynamoDB (CommentsTable with GSI)
- AWS Cognito (existing authentication)

### New API Routes

- `POST /posts/{postId}/comments` - Create comment
- `GET /posts/{postId}/comments` - Get comments (with pagination)
- `DELETE /posts/{postId}/comments/{commentId}` - Delete comment

### Environment Variables

- `COMMENTS_TABLE` - DynamoDB table name for comments
- `POSTS_TABLE` - DynamoDB table name for posts (existing)
- `USERS_TABLE` - DynamoDB table name for users (existing)
