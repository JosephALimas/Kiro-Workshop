const { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

// Mock uuid before requiring the handler
const mockUuidV4 = jest.fn(() => 'test-comment-id-123');
jest.mock('uuid', () => ({
  v4: mockUuidV4
}));

// Mock middleware to bypass authentication
jest.mock('../../common/middleware', () => ({
  withAuth: (handler) => handler
}));

// Create mock for DynamoDB Document Client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import handler after mocks are set up
const { handler } = require('./createComment');

// Test constants with valid UUIDs for validation
const TEST_POST_ID = '550e8400-e29b-41d4-a716-446655440000';
const TEST_USER_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
const TEST_USER_ID_2 = '7ca8c920-adbe-42e2-91c5-11d15fe541d9';
const NONEXISTENT_POST_ID = '8db9d030-bece-43f3-a2d6-22e26af652e0'; // Valid UUID format but doesn't exist

describe('createComment Lambda Function', () => {
  beforeEach(() => {
    // Reset all mocks before each test
    ddbMock.reset();
    jest.clearAllMocks();
    
    // Set environment variables
    process.env.POSTS_TABLE = 'TestPostsTable';
    process.env.COMMENTS_TABLE = 'TestCommentsTable';
    
    // Mock Date.now() for consistent timestamps
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2024-01-15T10:30:00.000Z');
    
    // Reset UUID mock
    mockUuidV4.mockReturnValue('test-comment-id-123');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * **Validates: Requirements 2.1, 2.2, 2.4, 9.1, 9.2**
   * Test valid comment creation
   */
  test('should create a comment successfully with valid content', async () => {
    const testPostId = '550e8400-e29b-41d4-a716-446655440000';
    const testUserId = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
    
    // Mock post exists
    ddbMock.on(GetCommand).resolves({
      Item: {
        id: testPostId,
        userId: testUserId,
        content: 'Test post',
        commentsCount: 5
      }
    });

    // Mock comment creation
    ddbMock.on(PutCommand).resolves({});

    // Mock comment count increment
    ddbMock.on(UpdateCommand).resolves({
      Attributes: {
        id: testPostId,
        commentsCount: 6
      }
    });

    const event = {
      pathParameters: { postId: testPostId },
      body: JSON.stringify({ content: 'Great post!' }),
      user: { id: testUserId, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment created successfully');
    expect(body.comment).toMatchObject({
      postId: TEST_POST_ID,
      userId: TEST_USER_ID,
      content: 'Great post!',
      createdAt: '2024-01-15T10:30:00.000Z',
      updatedAt: '2024-01-15T10:30:00.000Z'
    });
    expect(body.comment.id).toBeDefined();
    expect(typeof body.comment.id).toBe('string');

    // Verify DynamoDB calls
    const putCalls = ddbMock.commandCalls(PutCommand);
    expect(putCalls.length).toBe(1);
    expect(putCalls[0].args[0].input.TableName).toBe('TestCommentsTable');
    expect(putCalls[0].args[0].input.Item.content).toBe('Great post!');

    const updateCalls = ddbMock.commandCalls(UpdateCommand);
    expect(updateCalls.length).toBe(1);
    expect(updateCalls[0].args[0].input.TableName).toBe('TestPostsTable');
    expect(updateCalls[0].args[0].input.UpdateExpression).toContain('commentsCount');
  });

  /**
   * **Validates: Requirements 2.1, 9.1**
   * Test empty content rejection
   */
  test('should reject empty comment content', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: '' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment content is required');

    // Verify no database calls were made
    expect(ddbMock.commandCalls(GetCommand).length).toBe(0);
    expect(ddbMock.commandCalls(PutCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 2.1, 9.1**
   * Test whitespace-only content rejection
   */
  test('should reject whitespace-only comment content', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: '   \n\t  ' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment content cannot be empty');
  });

  /**
   * **Validates: Requirements 2.2, 9.1**
   * Test content exceeding 500 characters rejection
   */
  test('should reject content exceeding 500 characters', async () => {
    const longContent = 'a'.repeat(501);
    
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: longContent }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment content cannot exceed 500 characters');

    // Verify no database calls were made
    expect(ddbMock.commandCalls(GetCommand).length).toBe(0);
    expect(ddbMock.commandCalls(PutCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 2.2, 2.3**
   * Test content at exactly 500 characters is accepted
   */
  test('should accept content at exactly 500 characters', async () => {
    const maxContent = 'a'.repeat(500);
    
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post' }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 1 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: maxContent }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    
    const body = JSON.parse(result.body);
    expect(body.comment.content).toBe(maxContent);
    expect(body.comment.content.length).toBe(500);
  });

  /**
   * **Validates: Requirements 2.3**
   * Test leading and trailing whitespace trimming
   */
  test('should trim leading and trailing whitespace from content', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post' }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 1 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: '  Great post!  \n' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    
    const body = JSON.parse(result.body);
    expect(body.comment.content).toBe('Great post!');
  });

  /**
   * **Validates: Requirements 2.5, 9.2**
   * Test post not found error handling
   */
  test('should return 404 when post does not exist', async () => {
    // Mock post not found
    ddbMock.on(GetCommand).resolves({
      Item: undefined
    });

    const event = {
      pathParameters: { postId: NONEXISTENT_POST_ID },
      body: JSON.stringify({ content: 'Great post!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(404);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Post not found');

    // Verify no comment was created
    expect(ddbMock.commandCalls(PutCommand).length).toBe(0);
    expect(ddbMock.commandCalls(UpdateCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 1.4, 2.1**
   * Test comment count increment
   */
  test('should increment post comment count by exactly one', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post', commentsCount: 10 }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 11 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 'Nice!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);

    // Verify UpdateCommand was called with correct expression
    const updateCalls = ddbMock.commandCalls(UpdateCommand);
    expect(updateCalls.length).toBe(1);
    
    const updateInput = updateCalls[0].args[0].input;
    expect(updateInput.Key).toEqual({ id: TEST_POST_ID });
    expect(updateInput.UpdateExpression).toBe('SET commentsCount = if_not_exists(commentsCount, :zero) + :one');
    expect(updateInput.ExpressionAttributeValues).toEqual({
      ':zero': 0,
      ':one': 1
    });
  });

  /**
   * **Validates: Requirements 9.1**
   * Test missing post ID parameter
   */
  test('should return 400 when post ID is missing', async () => {
    const event = {
      pathParameters: {},
      body: JSON.stringify({ content: 'Great post!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Missing post ID');
  });

  /**
   * **Validates: Requirements 9.1**
   * Test missing request body
   */
  test('should return 400 when request body is missing', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Missing request body');
  });

  /**
   * **Validates: Requirements 9.1**
   * Test missing content field
   */
  test('should return 400 when content field is missing', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({}),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment content is required');
  });

  /**
   * **Validates: Requirements 9.1**
   * Test invalid content type (not a string)
   */
  test('should return 400 when content is not a string', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 123 }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Comment content is required');
  });

  /**
   * **Validates: Requirements 9.4**
   * Test database error handling
   */
  test('should return 500 when database operation fails', async () => {
    ddbMock.on(GetCommand).rejects(new Error('DynamoDB connection failed'));

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 'Great post!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Database error while verifying post');
  });

  /**
   * **Validates: Requirements 1.1, 1.2, 1.3**
   * Test complete comment object structure
   */
  test('should return complete comment object with all required fields', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post' }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 1 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 'Awesome!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    
    const body = JSON.parse(result.body);
    expect(body.comment).toHaveProperty('id');
    expect(typeof body.comment.id).toBe('string');
    expect(body.comment.id.length).toBeGreaterThan(0);
    expect(body.comment).toHaveProperty('postId', TEST_POST_ID);
    expect(body.comment).toHaveProperty('userId', TEST_USER_ID);
    expect(body.comment).toHaveProperty('content', 'Awesome!');
    expect(body.comment).toHaveProperty('createdAt');
    expect(body.comment).toHaveProperty('updatedAt');
    expect(body.comment.createdAt).toBe(body.comment.updatedAt);
  });

  /**
   * **Validates: Requirements 1.2**
   * Test user ID is taken from authenticated user, not request body
   */
  test('should use authenticated user ID, not request body', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post' }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 1 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ 
        content: 'Great post!',
        userId: 'malicious-user-id' // This should be ignored
      }),
      user: { id: 'authenticated-user-789', username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(201);
    
    const body = JSON.parse(result.body);
    expect(body.comment.userId).toBe('authenticated-user-789');
    expect(body.comment.userId).not.toBe('malicious-user-id');
  });

  /**
   * **Validates: Requirements 9.4**
   * Test environment variables not set
   */
  test('should return 500 when environment variables are not set', async () => {
    delete process.env.POSTS_TABLE;
    delete process.env.COMMENTS_TABLE;

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 'Great post!' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Server configuration error');
  });

  /**
   * **Validates: Requirements 9.1**
   * Test invalid JSON in request body
   */
  test('should return 400 when request body contains invalid JSON', async () => {
    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: '{ invalid json }',
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Invalid JSON in request body');
  });

  /**
   * Test CORS headers are present in all responses
   */
  test('should include CORS headers in success response', async () => {
    ddbMock.on(GetCommand).resolves({
      Item: { id: TEST_POST_ID, userId: TEST_USER_ID_2, content: 'Test post' }
    });
    ddbMock.on(PutCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: { id: TEST_POST_ID, commentsCount: 1 }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: 'Great!' }),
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
      pathParameters: { postId: TEST_POST_ID },
      body: JSON.stringify({ content: '' }),
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.headers).toHaveProperty('Access-Control-Allow-Origin', '*');
    expect(result.headers).toHaveProperty('Access-Control-Allow-Credentials', true);
    expect(result.headers).toHaveProperty('Content-Type', 'application/json');
  });
});
