const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, DeleteCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { withAuth } = require('../../common/middleware');
const { validatePathParameter } = require('../../common/validation');

// Initialize clients
const ddbClient = new DynamoDBClient();
const ddbDocClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Lambda handler for deleting a comment
 * 
 * Rate Limiting Strategy (Requirement 11.3):
 * - API Gateway provides account-level throttling (10,000 requests/second by default)
 * - Lambda concurrent execution limits provide additional protection
 * - Delete operations are naturally rate-limited by authorization (users can only delete their own comments)
 * - Current implementation relies on API Gateway default throttling
 * - Monitoring for rapid delete patterns can detect abuse or compromised accounts
 * 
 * @param {Object} event - API Gateway event with user info added by auth middleware
 * @returns {Object} - API Gateway response
 */
const handler = async (event) => {
  try {
    // Get post ID and comment ID from path parameters
    const postId = event.pathParameters?.postId;
    const commentId = event.pathParameters?.commentId;
    
    // Validate path parameters (Requirement 11.4)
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

    const commentIdValidation = validatePathParameter(commentId, 'comment ID');
    if (!commentIdValidation.valid) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: commentIdValidation.error }),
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

    // Fetch comment to verify existence and ownership
    let commentResult;
    try {
      const getCommentCommand = new GetCommand({
        TableName: commentsTableName,
        Key: { id: commentId }
      });
      
      commentResult = await ddbDocClient.send(getCommentCommand);
    } catch (dbError) {
      console.error('DynamoDB error fetching comment:', {
        commentId,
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
        body: JSON.stringify({ message: 'Database error while fetching comment' }),
      };
    }

    if (!commentResult.Item) {
      return {
        statusCode: 404,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment not found' }),
      };
    }

    const comment = commentResult.Item;

    // Verify authenticated user is comment owner (authorization check)
    if (comment.userId !== event.user.id) {
      return {
        statusCode: 403,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Unauthorized: You can only delete your own comments' }),
      };
    }

    // Verify comment belongs to specified post
    if (comment.postId !== postId) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true,
        },
        body: JSON.stringify({ message: 'Comment does not belong to this post' }),
      };
    }

    // Delete comment from CommentsTable
    try {
      const deleteCommand = new DeleteCommand({
        TableName: commentsTableName,
        Key: { id: commentId }
      });
      
      await ddbDocClient.send(deleteCommand);
    } catch (dbError) {
      console.error('DynamoDB error deleting comment:', {
        commentId,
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
        body: JSON.stringify({ message: 'Database error while deleting comment' }),
      };
    }

    // Atomically decrement commentsCount on PostsTable (ensure never negative)
    try {
      const updateCommand = new UpdateCommand({
        TableName: postsTableName,
        Key: { id: postId },
        UpdateExpression: 'SET commentsCount = if_not_exists(commentsCount, :one) - :one',
        ConditionExpression: 'attribute_exists(id) AND (attribute_not_exists(commentsCount) OR commentsCount > :zero)',
        ExpressionAttributeValues: {
          ':zero': 0,
          ':one': 1
        },
        ReturnValues: 'ALL_NEW'
      });
      
      await ddbDocClient.send(updateCommand);
    } catch (updateError) {
      // If condition fails (commentsCount is 0 or post doesn't exist), log but don't fail
      // The comment has already been deleted
      console.warn('Failed to decrement commentsCount:', {
        postId,
        commentId,
        error: updateError.message,
        errorName: updateError.name
      });
      
      // If post doesn't exist, that's an error we should report
      if (updateError.name === 'ConditionalCheckFailedException') {
        console.warn('Comment count was already 0 or post does not exist', { postId });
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
        message: 'Comment deleted successfully',
      }),
    };
  } catch (error) {
    console.error('Error deleting comment:', {
      error: error.message,
      errorName: error.name,
      stack: error.stack,
      postId: event.pathParameters?.postId,
      commentId: event.pathParameters?.commentId,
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
        message: 'Internal server error while deleting comment',
      }),
    };
  }
};

// Export the handler wrapped with authentication middleware
exports.handler = withAuth(handler);
