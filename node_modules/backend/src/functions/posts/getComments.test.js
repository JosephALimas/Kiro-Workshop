const { DynamoDBDocumentClient, QueryCommand, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { mockClient } = require('aws-sdk-client-mock');

// Mock middleware to bypass authentication
jest.mock('../../common/middleware', () => ({
  withAuth: (handler) => handler
}));

// Create mock for DynamoDB Document Client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import handler after mocks are set up
const { handler } = require('./getComments');

// Test constants with valid UUIDs for validation
const TEST_POST_ID = '550e8400-e29b-41d4-a716-446655440000';
const TEST_POST_ID_2 = '7ca8c920-adbe-42e2-91c5-11d15fe541d9';
const TEST_USER_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
const TEST_COMMENT_ID_1 = '8db9d030-bece-43f3-a2d6-22e26af652e0';
const TEST_COMMENT_ID_2 = '9eca0140-cfdf-44a4-b3e7-33f37ba763f1';

describe('getComments Lambda Function', () => {
  beforeEach(() => {
    // Reset all mocks before each test
    ddbMock.reset();
    jest.clearAllMocks();
    
    // Set environment variables
    process.env.COMMENTS_TABLE = 'TestCommentsTable';
    process.env.USERS_TABLE = 'TestUsersTable';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * **Validates: Requirements 3.1, 3.2, 3.3**
   * Test retrieving comments for existing post
   */
  test('should retrieve comments for existing post with user data', async () => {
    // Mock comments query result
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'First comment',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        },
        {
          id: TEST_COMMENT_ID_2,
          postId: TEST_POST_ID,
          userId: 'user-2',
          content: 'Second comment',
          createdAt: '2024-01-15T11:00:00.000Z',
          updatedAt: '2024-01-15T11:00:00.000Z'
        }
      ],
      LastEvaluatedKey: undefined
    });

    // Mock user data fetches
    ddbMock.on(GetCommand, {
      TableName: 'TestUsersTable',
      Key: { id: 'user-1' }
    }).resolves({
      Item: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice Smith'
      }
    });

    ddbMock.on(GetCommand, {
      TableName: 'TestUsersTable',
      Key: { id: 'user-2' }
    }).resolves({
      Item: {
        id: 'user-2',
        username: 'bob',
        displayName: 'Bob Jones'
      }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(2);
    expect(body.comments[0]).toMatchObject({
      id: TEST_COMMENT_ID_1,
      postId: TEST_POST_ID,
      userId: 'user-1',
      content: 'First comment',
      user: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice Smith'
      }
    });
    expect(body.comments[1]).toMatchObject({
      id: TEST_COMMENT_ID_2,
      postId: TEST_POST_ID,
      userId: 'user-2',
      content: 'Second comment',
      user: {
        id: 'user-2',
        username: 'bob',
        displayName: 'Bob Jones'
      }
    });
    expect(body.nextToken).toBeNull();
  });

  /**
   * **Validates: Requirements 3.4**
   * Test empty result for post with no comments
   */
  test('should return empty array for post with no comments', async () => {
    // Mock empty query result
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID_2 },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toEqual([]);
    expect(body.nextToken).toBeNull();

    // Verify query was made
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    
    // Verify no user fetches were attempted
    const getCalls = ddbMock.commandCalls(GetCommand);
    expect(getCalls.length).toBe(0);
  });

  /**
   * **Validates: Requirements 4.1, 4.4**
   * Test pagination with limit parameter
   */
  test('should respect limit parameter', async () => {
    const comments = Array.from({ length: 5 }, (_, i) => ({
      id: `comment-${i + 1}`,
      postId: TEST_POST_ID,
      userId: `user-${i + 1}`,
      content: `Comment ${i + 1}`,
      createdAt: `2024-01-15T10:${String(i).padStart(2, '0')}:00.000Z`,
      updatedAt: `2024-01-15T10:${String(i).padStart(2, '0')}:00.000Z`
    }));

    ddbMock.on(QueryCommand).resolves({
      Items: comments,
      LastEvaluatedKey: undefined
    });

    // Mock user data for all comments
    for (let i = 1; i <= 5; i++) {
      ddbMock.on(GetCommand, {
        TableName: 'TestUsersTable',
        Key: { id: `user-${i}` }
      }).resolves({
        Item: {
          id: `user-${i}`,
          username: `user${i}`,
          displayName: `User ${i}`
        }
      });
    }

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { limit: '5' },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(5);

    // Verify query was called with correct limit
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    expect(queryCalls[0].args[0].input.Limit).toBe(5);
  });

  /**
   * **Validates: Requirements 4.1, 4.4**
   * Test default limit of 20 when not specified
   */
  test('should use default limit of 20 when not specified', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);

    // Verify query was called with default limit
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    expect(queryCalls[0].args[0].input.Limit).toBe(20);
  });

  /**
   * **Validates: Requirements 4.4**
   * Test maximum limit enforcement (100)
   */
  test('should enforce maximum limit of 100', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { limit: '500' }, // Request more than max
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);

    // Verify query was called with max limit
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    expect(queryCalls[0].args[0].input.Limit).toBe(100);
  });

  /**
   * **Validates: Requirements 4.2, 4.3**
   * Test pagination token encoding and decoding
   */
  test('should return pagination token when more results exist', async () => {
    const lastEvaluatedKey = {
      id: 'comment-10',
      postId: TEST_POST_ID,
      createdAt: '2024-01-15T10:10:00.000Z'
    };

    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'First comment',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        }
      ],
      LastEvaluatedKey: lastEvaluatedKey
    });

    ddbMock.on(GetCommand).resolves({
      Item: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice Smith'
      }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { limit: '1' },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.nextToken).toBeDefined();
    expect(body.nextToken).not.toBeNull();
    expect(typeof body.nextToken).toBe('string');

    // Verify token can be decoded
    const decodedToken = JSON.parse(decodeURIComponent(body.nextToken));
    expect(decodedToken).toEqual(lastEvaluatedKey);
  });

  /**
   * **Validates: Requirements 4.3**
   * Test using pagination token to get next page
   */
  test('should use pagination token to retrieve next page', async () => {
    const exclusiveStartKey = {
      id: 'comment-10',
      postId: TEST_POST_ID,
      createdAt: '2024-01-15T10:10:00.000Z'
    };

    const encodedToken = encodeURIComponent(JSON.stringify(exclusiveStartKey));

    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: 'comment-11',
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'Next page comment',
          createdAt: '2024-01-15T10:11:00.000Z',
          updatedAt: '2024-01-15T10:11:00.000Z'
        }
      ],
      LastEvaluatedKey: undefined
    });

    ddbMock.on(GetCommand).resolves({
      Item: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice Smith'
      }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { nextToken: encodedToken },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0].id).toBe('comment-11');

    // Verify query was called with ExclusiveStartKey
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    expect(queryCalls[0].args[0].input.ExclusiveStartKey).toEqual(exclusiveStartKey);
  });

  /**
   * **Validates: Requirements 4.5**
   * Test invalid pagination token handling
   */
  test('should handle invalid pagination token gracefully', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { nextToken: 'invalid-token-data' },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toEqual([]);

    // Verify query was called without ExclusiveStartKey (falls back to first page)
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    expect(queryCalls[0].args[0].input.ExclusiveStartKey).toBeUndefined();
  });

  /**
   * **Validates: Requirements 3.2**
   * Test chronological ordering (oldest first)
   */
  test('should return comments in chronological order (oldest first)', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'First',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        },
        {
          id: TEST_COMMENT_ID_2,
          postId: TEST_POST_ID,
          userId: 'user-2',
          content: 'Second',
          createdAt: '2024-01-15T11:00:00.000Z',
          updatedAt: '2024-01-15T11:00:00.000Z'
        },
        {
          id: 'comment-3',
          postId: TEST_POST_ID,
          userId: 'user-3',
          content: 'Third',
          createdAt: '2024-01-15T12:00:00.000Z',
          updatedAt: '2024-01-15T12:00:00.000Z'
        }
      ],
      LastEvaluatedKey: undefined
    });

    // Mock user data
    for (let i = 1; i <= 3; i++) {
      ddbMock.on(GetCommand, {
        TableName: 'TestUsersTable',
        Key: { id: `user-${i}` }
      }).resolves({
        Item: {
          id: `user-${i}`,
          username: `user${i}`,
          displayName: `User ${i}`
        }
      });
    }

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(3);
    
    // Verify chronological order
    expect(body.comments[0].createdAt).toBe('2024-01-15T10:00:00.000Z');
    expect(body.comments[1].createdAt).toBe('2024-01-15T11:00:00.000Z');
    expect(body.comments[2].createdAt).toBe('2024-01-15T12:00:00.000Z');

    // Verify query used ScanIndexForward: true (ascending order)
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls[0].args[0].input.ScanIndexForward).toBe(true);
  });

  /**
   * **Validates: Requirements 9.5**
   * Test handling when user data cannot be fetched
   */
  test('should include comment without user data when user fetch fails', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'Comment with user',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        },
        {
          id: TEST_COMMENT_ID_2,
          postId: TEST_POST_ID,
          userId: 'user-missing',
          content: 'Comment without user',
          createdAt: '2024-01-15T11:00:00.000Z',
          updatedAt: '2024-01-15T11:00:00.000Z'
        }
      ],
      LastEvaluatedKey: undefined
    });

    // First user exists
    ddbMock.on(GetCommand, {
      TableName: 'TestUsersTable',
      Key: { id: 'user-1' }
    }).resolves({
      Item: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice Smith'
      }
    });

    // Second user doesn't exist
    ddbMock.on(GetCommand, {
      TableName: 'TestUsersTable',
      Key: { id: 'user-missing' }
    }).resolves({
      Item: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(2);
    
    // First comment should have user data
    expect(body.comments[0].user).toBeDefined();
    expect(body.comments[0].user.username).toBe('alice');
    
    // Second comment should not have user data
    expect(body.comments[1].user).toBeUndefined();
    expect(body.comments[1].id).toBe(TEST_COMMENT_ID_2);
  });

  /**
   * **Validates: Requirements 9.5**
   * Test handling when user fetch throws error
   */
  test('should include comment without user data when user fetch throws error', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-error',
          content: 'Comment',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        }
      ],
      LastEvaluatedKey: undefined
    });

    // User fetch throws error
    ddbMock.on(GetCommand).rejects(new Error('DynamoDB error'));

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0].user).toBeUndefined();
    expect(body.comments[0].id).toBe(TEST_COMMENT_ID_1);
  });

  /**
   * **Validates: Requirements 9.1**
   * Test missing post ID parameter
   */
  test('should return 400 when post ID is missing', async () => {
    const event = {
      pathParameters: {},
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Missing post ID');

    // Verify no database calls were made
    expect(ddbMock.commandCalls(QueryCommand).length).toBe(0);
  });

  /**
   * **Validates: Requirements 9.4**
   * Test database error handling
   */
  test('should return 500 when database query fails', async () => {
    ddbMock.on(QueryCommand).rejects(new Error('DynamoDB connection failed'));

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    
    const body = JSON.parse(result.body);
    expect(body.message).toBe('Database error while retrieving comments');
  });

  /**
   * **Validates: Requirements 9.4**
   * Test environment variables not set
   */
  test('should return 500 when environment variables are not set', async () => {
    delete process.env.COMMENTS_TABLE;
    delete process.env.USERS_TABLE;

    const event = {
      pathParameters: { postId: TEST_POST_ID },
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
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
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
      pathParameters: {},
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.headers).toHaveProperty('Access-Control-Allow-Origin', '*');
    expect(result.headers).toHaveProperty('Access-Control-Allow-Credentials', true);
    expect(result.headers).toHaveProperty('Content-Type', 'application/json');
  });

  /**
   * Test query uses correct GSI index
   */
  test('should query using postId-createdAt-index GSI', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    await handler(event);

    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls.length).toBe(1);
    
    const queryInput = queryCalls[0].args[0].input;
    expect(queryInput.IndexName).toBe('postId-createdAt-index');
    expect(queryInput.KeyConditionExpression).toBe('postId = :postId');
    expect(queryInput.ExpressionAttributeValues).toEqual({ ':postId': TEST_POST_ID });
  });

  /**
   * Test handling empty nextToken string
   */
  test('should handle empty nextToken string gracefully', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [],
      LastEvaluatedKey: undefined
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      queryStringParameters: { nextToken: '' },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);

    // Verify query was called without ExclusiveStartKey
    const queryCalls = ddbMock.commandCalls(QueryCommand);
    expect(queryCalls[0].args[0].input.ExclusiveStartKey).toBeUndefined();
  });

  /**
   * Test handling null LastEvaluatedKey
   */
  test('should return null nextToken when LastEvaluatedKey is null', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          id: TEST_COMMENT_ID_1,
          postId: TEST_POST_ID,
          userId: 'user-1',
          content: 'Comment',
          createdAt: '2024-01-15T10:00:00.000Z',
          updatedAt: '2024-01-15T10:00:00.000Z'
        }
      ],
      LastEvaluatedKey: null
    });

    ddbMock.on(GetCommand).resolves({
      Item: {
        id: 'user-1',
        username: 'alice',
        displayName: 'Alice'
      }
    });

    const event = {
      pathParameters: { postId: TEST_POST_ID },
      user: { id: TEST_USER_ID, username: 'testuser' }
    };

    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    
    const body = JSON.parse(result.body);
    expect(body.nextToken).toBeNull();
  });
});
