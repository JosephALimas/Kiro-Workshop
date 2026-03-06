const { DynamoDBDocumentClient, GetCommand, DeleteCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

// Mock middleware to bypass authentication
jest.mock('../../common/middleware', () => ({
  withAuth: (handler) => handler
}));

// Create mock for DynamoDB Document Client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import handler after mocks are set up
const { handler } = require('./deleteComment');

// Test constants with valid UUIDs for validation
const TEST_POST_ID = '550e8400-e29b-41d4-a716-446655440000';
const TEST_COMMENT_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
const TEST_USER_ID = '7ca8c920-adbe-42e2-91c5-11d15fe541d9';
const TEST_USER_ID_2 = '8db9d030-bece-43f3-a2d6-22e26af652e0';
const NONEXISTENT_COMMENT_ID = '9eca0140-cfdf-44a4-b3e7-33f37ba763f1'; // Valid UUID format but doesn't exist

describe('deleteComment Lambda Function', () => {
  beforeEach(() => {
    // Reset all mocks before each test
    ddbMock.reset();
    jest.clearAllMocks();
    
    // Set environment variables
    process.env.POSTS_TABLE = 'TestPostsTable';
    process.env.COMMENTS_TABLE = 'TestCommentsTable';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * **Validates: Requirements 5.1, 5.2, 9.2**
   * Test successful deletion by comment owner
   */
  test('should delete comment successfully by owner', async () => {
    // Mock comment exists and belongs to user
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: TEST_POST_ID,
        userId: TEST_USER_ID,
        content: 'Test comment',
        createdAt: '2024-01-15T10:30:00.000Z',
        updatedAt: '2024-01-15T10:30:00.000Z'
      }
    });

    // Mock comment deletion
    ddbMock.on(DeleteCommand).resolves({});

    // Mock comment count decrement
    ddbMock.on(UpdateCommand).resolves({
      Attributes: {
        id: TEST_POST_ID,
        commentsCount: 4
      }
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment deleted successfully');

    // Verify DynamoDB calls
    const getCalls = ddbMock.commandCalls(GetCommand);
    expect(getCalls.length).toBe(1);
    expect(getCalls[0].args[0].input.TableName).toBe('TestCommentsTable');
    expect(getCalls[0].args[0].input.Key).toEqual({ id: TEST_COMMENT_ID });

    const deleteCalls = ddbMock.commandCalls(DeleteCommand);
    expect(deleteCalls.length).toBe(1);
    expect(deleteCalls[0].args[0].input.TableName).toBe('TestCommentsTable');
    expect(deleteCalls[0].args[0].input.Key).toEqual({ id: TEST_COMMENT_ID });

    const updateCalls = ddbMock.commandCalls(UpdateCommand);
    expect(updateCalls.length).toBe(1);
    expect(updateCalls[0].args[0].input.TableName).toBe('TestPostsTable');
    expect(updateCalls[0].args[0].input.Key).toEqual({ id: TEST_POST_ID });
  });

  /**
   * **Validates: Requirements 5.3, 6.3, 9.3**
   * Test authorization failure for non-owner
   */
  test('should reject deletion by non-owner with 403', async () => {
    // Mock comment exists but belongs to different user
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: TEST_POST_ID,
        userId: TEST_USER_ID_2,
        content: 'Test comment',
        createdAt: '2024-01-15T10:30:00.000Z',
        updatedAt: '2024-01-15T10:30:00.000Z'
      }
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(403);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Unauthorized: You can only delete your own comments');

    // Verify comment was NOT deleted
    expect(ddbMock.commandCalls(DeleteCommand).length).toBe(0);
    expect(ddbMock.commandCalls(UpdateCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 5.4, 9.2**
   * Test comment not found error handling
   */
  test('should return 404 when comment does not exist', async () => {
    // Mock comment not found
    ddbMock.on(GetCommand).resolves({
      Item: undefined
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: NONEXISTENT_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(404);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment not found');

    // Verify no deletion or update was attempted
    expect(ddbMock.commandCalls(DeleteCommand).length).toBe(0);
    expect(ddbMock.commandCalls(UpdateCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 5.2, 5.5**
   * Test comment count decrement
   */
  test('should decrement post comment count by exactly one', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: TEST_POST_ID,
        userId: TEST_USER_ID,
        content: 'Test comment'
      }
    });
    ddbMock.on(DeleteCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 9 }
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);

    // Verify UpdateCommand was called with correct expression
    const updateCalls = ddbMock.commandCalls(UpdateCommand);
    expect(updateCalls.length).toBe(1);
    
    const updateInput = updateCalls[0].args[0].input;
    expect(updateInput.Key).toEqual({ id: TEST_POST_ID });
    expect(updateInput.UpdateExpression).toBe('SET commentsCount = if_not_exists(commentsCount, :one) - :one');
    expect(updateInput.ConditionExpression).toContain('commentsCount > :zero');
    expect(updateInput.ExpressionAttributeValues).toEqual({
      ':zero': 0,
      ':one': 1
    });
  });

  /**
   * **Validates: Requirements 9.3**
   * Test post ID mismatch error
   */
  test('should return 400 when comment does not belong to specified post', async () => {
    // Mock comment exists but belongs to different post
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: 'different-post-999',
        userId: TEST_USER_ID,
        content: 'Test comment'
      }
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment does not belong to this post');

    // Verify no deletion or update was attempted
    expect(ddbMock.commandCalls(DeleteCommand).length).toBe(0);
    expect(ddbMock.commandCalls(UpdateCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 9.2**
   * Test missing post ID parameter
   */
  test('should return 400 when post ID is missing', async () => {
    const event = {
      pathParameters: { 
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Missing post ID');

    // Verify no database calls were made
    expect(ddbMock.commandCalls(GetCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 9.2**
   * Test missing comment ID parameter
   */
  test('should return 400 when comment ID is missing', async () => {
    const event = {
      pathParameters: { 
        postId: TEST_POST_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Missing comment ID');

    // Verify no database calls were made
    expect(ddbMock.commandCalls(GetCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 9.4**
   * Test database error handling during comment fetch
   */
  test('should return 500 when database operation fails', async () => {
    ddbMock.on(GetCommand).rejects(new Error('DynamoDB connection failed'));

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Database error while fetching comment');
  });

  /**
   * **Validates: Requirements 5.5**
   * Test comment count never goes negative
   */
  test('should handle comment count decrement when count is already zero', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: TEST_POST_ID,
        userId: TEST_USER_ID,
        content: 'Test comment'
      }
    });
    ddbMock.on(DeleteCommand).resolves({});
    
    // Mock conditional check failure (count is 0)
    const conditionalError = new Error('ConditionalCheckFailedException');
    conditionalError.name = 'ConditionalCheckFailedException';
    ddbMock.on(UpdateCommand).rejects(conditionalError);

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    // Should still return success since comment was deleted
    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment deleted successfully');

    // Verify comment was deleted even though count update failed
    expect(ddbMock.commandCalls(DeleteCommand).length).toBe(1);
  });

  /**
   * **Validates: Requirements 9.4**
   * Test environment variables not set
   */
  test('should return 500 when environment variables are not set', async () => {
    delete process.env.POSTS_TABLE;
    delete process.env.COMMENTS_TABLE;

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Server configuration error');
  });

  /**
   * Test CORS headers are present in success response
   */
  test('should include CORS headers in success response', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: TEST_COMMENT_ID,
        postId: TEST_POST_ID,
        userId: TEST_USER_ID,
        content: 'Test comment'
      }
    });
    ddbMock.on(DeleteCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 4 }
    });

    const event = {
      pathParameters: { 
        postId: TEST_POST_ID,
        commentId: TEST_COMMENT_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.headers).toHaveProperty('Access-Control-Allow-Origin', '*');
    expect(result.headers).toHaveProperty('Access-Control-Allow-Credentials', true);
    expect(result.headers).toHaveProperty('Content-Type', 'application/json');
  });

  /**
   * Test CORS headers are present in error responses
   */
  test('should include CORS headers in error response', async () => {
    const event = {
      pathParameters: { 
        postId: TEST_POST_ID
      },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.headers).toHaveProperty('Access-Control-Allow-Origin', '*');
    expect(result.headers).toHaveProperty('Access-Control-Allow-Credentials', true);
    expect(result.headers).toHaveProperty('Content-Type', 'application/json');
  });

  /**
   * Test deletion with all valid parameters
   */
  test('should successfully delete comment with all valid parameters', async () => {
    const validPostId = 'aeb0c250-dfef-45b5-a4f8-44a48cb874a2';
    const validCommentId = 'bfc1d360-eff0-46c6-b5a9-55b59da985b3';
    const validUserId = 'cfd2e470-f001-47d7-c6ba-66c6aea096c4';
    
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: validCommentId,
        postId: validPostId,
        userId: validUserId,
        content: 'This is a test comment',
        createdAt: '2024-01-15T10:30:00.000Z',
        updatedAt: '2024-01-15T10:30:00.000Z'
      }
    });
    ddbMock.on(DeleteCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: validPostId, commentsCount: 2 }
    });

    const event = {
      pathParameters: { 
        postId: validPostId,
        commentId: validCommentId
      },
      user: { id: validUserId, username: 'johndoe' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment deleted successfully');

    // Verify all operations were performed
    expect(ddbMock.commandCalls(GetCommand).length).toBe(1);
    expect(ddbMock.commandCalls(DeleteCommand).length).toBe(1);
    expect(ddbMock.commandCalls(UpdateCommand).length).toBe(1);
  });
});
