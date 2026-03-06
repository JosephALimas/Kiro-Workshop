# Rate Limiting Strategy for Comment System

## Overview

This document describes the rate limiting strategy for the post comments feature, addressing Requirement 11.3 (Security - Rate Limiting).

## Current Implementation

### API Gateway Default Throttling

The comment endpoints currently rely on AWS API Gateway's built-in throttling mechanisms:

- **Account-level throttling**: 10,000 requests per second by default
- **Burst capacity**: 5,000 requests
- **Per-route throttling**: Can be configured on individual API Gateway routes
- **Lambda concurrency limits**: Provides additional protection against excessive invocations

### Lambda-Level Protection

Each Lambda function has:
- **Reserved concurrency**: Can be configured to limit concurrent executions
- **Timeout protection**: Functions timeout after a configured duration
- **Error handling**: Proper error responses prevent resource exhaustion

## Recommended Enhancements

### 1. Per-User Rate Limiting for Comment Creation

**Problem**: A single user could spam comments, even within API Gateway limits.

**Solution Options**:

#### Option A: API Gateway Usage Plans (Recommended for Production)
```typescript
// In infrastructure/lib/app-stack.ts
const usagePlan = api.addUsagePlan('CommentUsagePlan', {
  name: 'Comment API Usage Plan',
  throttle: {
    rateLimit: 10,      // 10 requests per second per user
    burstLimit: 20      // Allow bursts up to 20 requests
  },
  quota: {
    limit: 1000,        // 1000 requests per day per user
    period: apigateway.Period.DAY
  }
});
```

#### Option B: DynamoDB-Based Rate Limiting
```javascript
// Pseudo-code for per-user rate limiting
async function checkRateLimit(userId, action) {
  const key = `ratelimit:${userId}:${action}`;
  const window = 60; // 60 seconds
  const limit = 10;  // 10 comments per minute
  
  // Query DynamoDB for recent requests
  const recentRequests = await getRecentRequests(userId, action, window);
  
  if (recentRequests.length >= limit) {
    throw new Error('Rate limit exceeded. Please try again later.');
  }
  
  // Record this request
  await recordRequest(userId, action, Date.now());
}
```

#### Option C: AWS WAF Rate-Based Rules
```typescript
// Configure WAF rate-based rule
const rateBasedRule = new wafv2.CfnWebACL({
  rules: [{
    name: 'CommentRateLimit',
    priority: 1,
    statement: {
      rateBasedStatement: {
        limit: 100,  // 100 requests per 5 minutes
        aggregateKeyType: 'IP'
      }
    },
    action: { block: {} }
  }]
});
```

### 2. Monitoring and Alerting

**CloudWatch Metrics to Monitor**:
- `4XXError` and `5XXError` rates
- `Count` (total requests per endpoint)
- `Latency` (p50, p99)
- Lambda `ConcurrentExecutions`
- Lambda `Throttles`

**Recommended Alarms**:
```typescript
// Example CloudWatch alarm for comment creation rate
new cloudwatch.Alarm(this, 'HighCommentCreationRate', {
  metric: createCommentFunction.metricInvocations(),
  threshold: 1000,
  evaluationPeriods: 1,
  datapointsToAlarm: 1,
  comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
  treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
});
```

### 3. Exponential Backoff for Clients

**Frontend Implementation**:
```typescript
async function createCommentWithRetry(postId, content, token, maxRetries = 3) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await createComment(postId, content, token);
    } catch (error) {
      if (error.status === 429) { // Too Many Requests
        const delay = Math.pow(2, attempt) * 1000; // Exponential backoff
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw new Error('Rate limit exceeded. Please try again later.');
}
```

## Per-User Throttling Considerations

### Comment Creation (POST /posts/{postId}/comments)

**Recommended Limits**:
- **Per-user rate**: 10 comments per minute
- **Burst allowance**: 20 comments in a short burst
- **Daily quota**: 500 comments per day

**Rationale**:
- Prevents comment spam
- Allows legitimate rapid responses in active discussions
- Daily quota prevents sustained abuse

### Comment Retrieval (GET /posts/{postId}/comments)

**Recommended Limits**:
- **Per-user rate**: 100 requests per minute
- **Pagination**: Max 100 comments per request (already implemented)

**Rationale**:
- Read operations can have higher limits
- Pagination prevents large response payloads
- Caching can reduce actual database queries

### Comment Deletion (DELETE /posts/{postId}/comments/{commentId})

**Recommended Limits**:
- **Per-user rate**: 20 deletions per minute
- **Natural limit**: Users can only delete their own comments

**Rationale**:
- Authorization provides natural rate limiting
- Prevents rapid delete/recreate spam patterns
- Monitoring can detect compromised accounts

## Implementation Priority

1. **Immediate** (Already Done):
   - API Gateway default throttling ✓
   - Lambda concurrency limits ✓
   - Input validation ✓

2. **Short-term** (Next Sprint):
   - CloudWatch monitoring and alarms
   - Frontend exponential backoff
   - Per-route API Gateway throttling

3. **Medium-term** (Future Enhancement):
   - API Gateway Usage Plans with per-user limits
   - DynamoDB-based rate limiting for fine-grained control
   - AWS WAF integration for IP-based rate limiting

## Testing Rate Limits

### Load Testing
```bash
# Use artillery or similar tool
artillery quick --count 100 --num 10 \
  -H "Authorization: Bearer $TOKEN" \
  -p '{"content":"Test comment"}' \
  https://api.example.com/posts/test-post-id/comments
```

### Monitoring During Tests
- Check CloudWatch Lambda metrics
- Monitor API Gateway throttling metrics
- Verify error responses (429 Too Many Requests)
- Confirm legitimate requests still succeed

## References

- AWS API Gateway Throttling: https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html
- Lambda Concurrency: https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html
- AWS WAF Rate-Based Rules: https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html
- Requirement 11.3: Security - Rate Limiting (requirements.md)
