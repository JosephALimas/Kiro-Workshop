const { 
  isValidUUID, 
  validatePathParameter, 
  validateLimit, 
  validateNextToken 
} = require('./validation');

describe('Validation Utilities', () => {
  describe('isValidUUID', () => {
    test('should return true for valid UUID v4', () => {
      expect(isValidUUID('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(isValidUUID('6ba7b810-9dad-41d1-80b4-00c04fd430c8')).toBe(true);
    });

    test('should return false for invalid UUID', () => {
      expect(isValidUUID('not-a-uuid')).toBe(false);
      expect(isValidUUID('123')).toBe(false);
      expect(isValidUUID('')).toBe(false);
      expect(isValidUUID(null)).toBe(false);
      expect(isValidUUID(undefined)).toBe(false);
    });

    test('should return false for UUID with wrong version', () => {
      // UUID v1 (version digit is 1, not 4)
      expect(isValidUUID('550e8400-e29b-11d4-a716-446655440000')).toBe(false);
    });

    test('should return false for path traversal attempts', () => {
      expect(isValidUUID('../../../etc/passwd')).toBe(false);
      expect(isValidUUID('550e8400/../41d4-a716-446655440000')).toBe(false);
    });
  });

  describe('validatePathParameter', () => {
    test('should validate correct UUID path parameter', () => {
      const result = validatePathParameter('550e8400-e29b-41d4-a716-446655440000', 'postId');
      expect(result.valid).toBe(true);
      expect(result.error).toBeNull();
    });

    test('should reject missing parameter', () => {
      const result = validatePathParameter(null, 'postId');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Missing postId');
    });

    test('should reject invalid UUID format', () => {
      const result = validatePathParameter('invalid-uuid', 'postId');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Invalid postId format');
    });

    test('should reject path traversal attempts', () => {
      const result1 = validatePathParameter('../../../etc/passwd', 'postId');
      expect(result1.valid).toBe(false);
      expect(result1.error).toBe('Invalid postId format');

      const result2 = validatePathParameter('test/path', 'postId');
      expect(result2.valid).toBe(false);
      expect(result2.error).toBe('Invalid postId format');

      const result3 = validatePathParameter('test\\path', 'postId');
      expect(result3.valid).toBe(false);
      expect(result3.error).toBe('Invalid postId format');
    });

    test('should reject non-string values', () => {
      const result = validatePathParameter(12345, 'postId');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Invalid postId format');
    });
  });

  describe('validateLimit', () => {
    test('should return default value when no limit provided', () => {
      expect(validateLimit(null, 20, 100)).toBe(20);
      expect(validateLimit(undefined, 20, 100)).toBe(20);
      expect(validateLimit('', 20, 100)).toBe(20);
    });

    test('should parse and return valid limit', () => {
      expect(validateLimit('10', 20, 100)).toBe(10);
      expect(validateLimit('50', 20, 100)).toBe(50);
      expect(validateLimit(25, 20, 100)).toBe(25);
    });

    test('should enforce maximum limit', () => {
      expect(validateLimit('150', 20, 100)).toBe(100);
      expect(validateLimit('1000', 20, 100)).toBe(100);
      expect(validateLimit(200, 20, 100)).toBe(100);
    });

    test('should return default for invalid values', () => {
      expect(validateLimit('invalid', 20, 100)).toBe(20);
      expect(validateLimit('abc', 20, 100)).toBe(20);
      expect(validateLimit(-5, 20, 100)).toBe(20);
      expect(validateLimit(0, 20, 100)).toBe(20);
    });

    test('should handle edge cases', () => {
      expect(validateLimit('1', 20, 100)).toBe(1);
      expect(validateLimit('100', 20, 100)).toBe(100);
    });
  });

  describe('validateNextToken', () => {
    test('should parse valid nextToken', () => {
      const token = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        postId: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
        createdAt: '2024-01-15T10:30:00.000Z'
      };
      const encoded = encodeURIComponent(JSON.stringify(token));
      
      const result = validateNextToken(encoded);
      expect(result).toEqual(token);
    });

    test('should return null for missing token', () => {
      expect(validateNextToken(null)).toBeNull();
      expect(validateNextToken(undefined)).toBeNull();
      expect(validateNextToken('')).toBeNull();
    });

    test('should return null for invalid JSON', () => {
      expect(validateNextToken('not-json')).toBeNull();
      expect(validateNextToken('{"invalid":')).toBeNull();
    });

    test('should return null for token missing required fields', () => {
      const invalidToken1 = { id: 'test' }; // Missing postId and createdAt
      const encoded1 = encodeURIComponent(JSON.stringify(invalidToken1));
      expect(validateNextToken(encoded1)).toBeNull();

      const invalidToken2 = { postId: 'test', createdAt: 'test' }; // Missing id
      const encoded2 = encodeURIComponent(JSON.stringify(invalidToken2));
      expect(validateNextToken(encoded2)).toBeNull();
    });

    test('should return null for non-object token', () => {
      const encoded1 = encodeURIComponent(JSON.stringify('string'));
      expect(validateNextToken(encoded1)).toBeNull();

      const encoded2 = encodeURIComponent(JSON.stringify(123));
      expect(validateNextToken(encoded2)).toBeNull();

      const encoded3 = encodeURIComponent(JSON.stringify(null));
      expect(validateNextToken(encoded3)).toBeNull();
    });

    test('should return null for token with wrong field types', () => {
      const invalidToken = {
        id: 123, // Should be string
        postId: 'valid',
        createdAt: 'valid'
      };
      const encoded = encodeURIComponent(JSON.stringify(invalidToken));
      expect(validateNextToken(encoded)).toBeNull();
    });

    test('should handle malicious input safely', () => {
      // SQL injection attempt
      expect(validateNextToken("'; DROP TABLE comments; --")).toBeNull();
      
      // XSS attempt
      expect(validateNextToken('<script>alert("xss")</script>')).toBeNull();
      
      // Path traversal
      expect(validateNextToken('../../../etc/passwd')).toBeNull();
    });
  });
});
