const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');
const { withAuth } = require('../../common/middleware');
const { validatePathParameter } = require('../../common/validation');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for creating a new comment on a post
 * 
 * Rate Limiting Strategy (Requirement 11.3):
 * - API Gateway provides account-level throttling (10,000 requests/second by default)
 * - Lambda concurrent execution limits provide additional protection
 * - Per-user rate limiting can be implemented using:
 *   1. API Gateway Usage Plans with API keys for authenticated users
 *   2. DynamoDB-based rate limiting (track requests per user per time window)
 *   3. AWS WAF rate-based rules at the API Gateway level
 * - For comment creation specifically, consider:
 *   - Limiting users to N comments per minute (e.g., 10 comments/minute)
 *   - Implementing exponential backoff for repeated violations
 *   - Monitoring CloudWatch metrics for abuse patterns
 * - Current implementation relies on API Gateway default throttling
 * - Future enhancement: Add DynamoDB-based per-user rate limiting for comment creation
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

    if (!event.body) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Missing request body' }),
      };
    }

    // Parse request body with error handling
    let content;
    try {
      const body = JSON.parse(event.body);
      content = body.content;
    } catch (parseError) {
      console.error('JSON parse error:', {
        error: parseError.message,
        body: event.body
      });
      
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Invalid JSON in request body' }),
      };
    }
    
    // Validate comment content
    if (!content || typeof content !== 'string') {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment content is required' }),
      };
    }

    // Trim whitespace
    const trimmedContent = content.trim();
    
    if (trimmedContent === '') {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment content cannot be empty' }),
      };
    }
    
    // Validate content length (max 500 characters)
    const MAX_CONTENT_LENGTH = 500;
    if (trimmedContent.length > MAX_CONTENT_LENGTH) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: `Comment content cannot exceed ${MAX_CONTENT_LENGTH} characters` }),
      };
    }
    
    const postsTableName = process.env.POSTS_TABLE;
    const commentsTableName = process.env.COMMENTS_TABLE;
    
    if (!postsTableName || !commentsTableName) {
      console.error('Missing environment variables:', {
        POSTS_TABLE: !!postsTableName,
        COMMENTS_TABLE: !!commentsTableName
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

    // Verify post exists
    let postResult;
    try {
      const getPostCommand = new GetCommand({
        TableName: postsTableName,
        Key: { id: postId }
      });
      
      postResult = await ddbDocClient.send(getPostCommand);
    } catch (dbError) {
      console.error('DynamoDB error fetching post:', {
        postId,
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
        body: JSON.stringify({ message: 'Database error while verifying post' }),
      };
    }

    if (!postResult.Item) {
      return {
        statusCode: 404,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Post not found' }),
      };
    }

    // Create comment
    const commentId = uuidv4();
    const timestamp = new Date().toISOString();
    
    const comment = {
      id: commentId,
      postId: postId,
      userId: event.user.id,
      content: trimmedContent,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    // Store comment in database
    try {
      const putCommand = new PutCommand({
        TableName: commentsTableName,
        Item: comment,
      });
      
      await ddbDocClient.send(putCommand);
    } catch (dbError) {
      console.error('DynamoDB error creating comment:', {
        commentId,
        postId,
        userId: event.user.id,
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
        body: JSON.stringify({ message: 'Database error while creating comment' }),
      };
    }

    // Atomically increment commentsCount on PostsTable
    try {
      const updateCommand = new UpdateCommand({
        TableName: postsTableName,
        Key: { id: postId },
        UpdateExpression: 'SET commentsCount = if_not_exists(commentsCount, :zero) + :one',
        ExpressionAttributeValues: {
          ':zero': 0,
          ':one': 1
        },
        ReturnValues: 'ALL_NEW'
      });
      
      await ddbDocClient.send(updateCommand);
    } catch (dbError) {
      console.error('DynamoDB error updating comment count:', {
        postId,
        commentId,
        error: dbError.message,
        errorName: dbError.name,
        errorCode: dbError.$metadata?.httpStatusCode
      });
      
      // Comment was created but count update failed - log for monitoring
      console.warn('Comment created successfully but comment count update failed', {
        commentId,
        postId
      });
      
      return {
        statusCode: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Database error while updating comment count' }),
      };
    }

    return {
      statusCode: 201,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'Comment created successfully',
        comment,
      }),
    };
  } catch (error) {
    console.error('Error creating comment:', {
      error: error.message,
      errorName: error.name,
      stack: error.stack,
      postId: event.pathParameters?.postId,
      userId: event.user?.id
    });
    
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'Internal server error while creating comment',
      }),
    };
  }
};

// Export the handler wrapped with authentication middleware
exports.handler = withAuth(handler);
