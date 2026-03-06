const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { withAuth } = require('../../common/middleware');
const { validatePathParameter, validateLimit, validateNextToken } = require('../../common/validation');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for getting comments for a post
 * 
 * Rate Limiting Strategy (Requirement 11.3):
 * - API Gateway provides account-level throttling (10,000 requests/second by default)
 * - Lambda concurrent execution limits provide additional protection
 * - Read operations (like getComments) typically have higher rate limits than write operations
 * - Pagination (limit parameter) helps prevent abuse by limiting response size
 * - Current implementation relies on API Gateway default throttling
 * - CloudWatch metrics can monitor for unusual access patterns
 * 
 * @param {Object} event - API Gateway event with user info added by auth middleware
 * @returns {Object} - API Gateway response
 */
const handler = async (event) => {
  try {
    // Get post ID from path parameter
    const postId = event.pathParameters?.postId;
    
    // Validate path parameter (Requirement 11.4)
    const postIdValidation = validatePathParameter(postId, 'post ID');
    if (!postIdValidation.valid) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: postIdValidation.error }),
      };
    }

    const commentsTableName = process.env.COMMENTS_TABLE;
    const usersTableName = process.env.USERS_TABLE;
    
    if (!commentsTableName || !usersTableName) {
      console.error('Missing environment variables:', {
        COMMENTS_TABLE: !!commentsTableName,
        USERS_TABLE: !!usersTableName
      });
      
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Server configuration error' }),
      };
    }

    // Parse query parameters with validation (Requirement 11.4)
    const queryParams = event.queryStringParameters || {};
    const DEFAULT_LIMIT = 20;
    const MAX_LIMIT = 100;
    
    // Validate and sanitize limit parameter
    const limit = validateLimit(queryParams.limit, DEFAULT_LIMIT, MAX_LIMIT);
    
    // Validate and sanitize nextToken parameter
    const nextToken = validateNextToken(queryParams.nextToken);

    // Query comments using GSI
    const queryCommandParams = {
      TableName: commentsTableName,
      IndexName: 'postId-createdAt-index',
      KeyConditionExpression: 'postId = :postId',
      ExpressionAttributeValues: {
        ':postId': postId,
      },
      ScanIndexForward: true, // Ascending order (oldest first)
      Limit: limit,
    };
    
    // Only add ExclusiveStartKey if nextToken exists and is valid
    if (nextToken && typeof nextToken === 'object' && Object.keys(nextToken).length > 0) {
      queryCommandParams.ExclusiveStartKey = nextToken;
    }
    
    let result;
    try {
      const queryCommand = new QueryCommand(queryCommandParams);
      result = await ddbDocClient.send(queryCommand);
    } catch (dbError) {
      console.error('DynamoDB error querying comments:', {
        postId,
        limit,
        error: dbError.message,
        errorName: dbError.name,
        errorCode: dbError.$metadata?.httpStatusCode
      });
      
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Database error while retrieving comments' }),
      };
    }
    
    const comments = result.Items || [];
    const lastEvaluatedKey = result.LastEvaluatedKey;

    // Fetch user data for each comment
    const commentsWithUsers = [];
    for (const comment of comments) {
      try {
        const getUserCommand = new GetCommand({
          TableName: usersTableName,
          Key: { id: comment.userId }
        });
        
        const userResult = await ddbDocClient.send(getUserCommand);
        
        if (userResult.Item) {
          // Add user data to comment
          commentsWithUsers.push({
            ...comment,
            user: {
              id: userResult.Item.id,
              username: userResult.Item.username,
              displayName: userResult.Item.displayName,
            }
          });
        } else {
          // If user not found, include comment without user data
          console.warn(`User not found for comment ${comment.id}, userId: ${comment.userId}`);
          commentsWithUsers.push(comment);
        }
      } catch (error) {
        // If user fetch fails, include comment without user data and log warning
        console.warn(`Error fetching user data for comment ${comment.id}:`, error);
        commentsWithUsers.push(comment);
      }
    }

    // Encode the next token
    let encodedNextToken = null;
    if (lastEvaluatedKey && Object.keys(lastEvaluatedKey).length > 0) {
      try {
        encodedNextToken = encodeURIComponent(JSON.stringify(lastEvaluatedKey));
      } catch (error) {
        console.error('Error encoding lastEvaluatedKey:', error);
        encodedNextToken = null;
      }
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        comments: commentsWithUsers,
        nextToken: encodedNextToken,
      }),
    };
  } catch (error) {
    console.error('Error getting comments:', {
      error: error.message,
      errorName: error.name,
      stack: error.stack,
      postId: event.pathParameters?.postId
    });
    
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'Internal server error while retrieving comments',
      }),
    };
  }
};

// Export the handler wrapped with authentication middleware
exports.handler = withAuth(handler);
