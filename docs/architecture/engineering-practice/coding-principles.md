# Coding Principles

This document outlines coding standards, conventions, and best practices for the 24Indoor.AI platform.

## Language-Specific Principles

### TypeScript (L2, L3)

#### Type Safety
- **Strict mode enabled:** `strict: true` in `tsconfig.json`
- **No `any` types:** Use `unknown` and type guards instead
- **Explicit return types:** Functions should have explicit return types
- **Interface over type:** Prefer `interface` for object shapes

```typescript
// ✅ Good
interface UserProfile {
  userId: string;
  email: string;
  department?: string;
}

function getUserProfile(userId: string): Promise<UserProfile> {
  // ...
}

// ❌ Bad
function getUserProfile(userId: any): any {
  // ...
}
```

#### Error Handling
- **Use custom error types:** `GatewayError`, `ServiceUnavailableError`
- **Never swallow errors:** Always log or handle errors
- **Provide context:** Error messages should include relevant context

```typescript
// ✅ Good
try {
  await l4aClient.syncIdentity(request);
} catch (error) {
  console.error('Identity sync failed:', error);
  throw new GatewayError(
    `Failed to sync identity: ${error instanceof Error ? error.message : 'Unknown error'}`,
    500
  );
}

// ❌ Bad
try {
  await l4aClient.syncIdentity(request);
} catch (error) {
  // Silent failure
}
```

#### Async/Await
- **Prefer async/await:** Over promise chains
- **Handle errors:** Always use try/catch with async/await
- **Parallel operations:** Use `Promise.all()` when possible

```typescript
// ✅ Good
const [user, roles] = await Promise.all([
  getUser(userId),
  getRoles(userId),
]);

// ❌ Bad
const user = await getUser(userId);
const roles = await getRoles(userId); // Sequential, slower
```

### Python (L4, L5)

#### Type Hints
- **Use type hints:** All function parameters and return types
- **Use `Optional`:** For nullable values
- **Use `Union`:** For multiple possible types

```python
# ✅ Good
from typing import Optional, List
from uuid import UUID

def upsert_user(
    db: Session,
    entra_oid: UUID,
    email: str,
    department: Optional[str] = None,
) -> User:
    # ...

# ❌ Bad
def upsert_user(db, entra_oid, email, department=None):
    # ...
```

#### Error Handling
- **Use specific exceptions:** `ValueError`, `HTTPException`, custom exceptions
- **Include context:** Error messages should explain what went wrong
- **Log before raising:** Log errors before re-raising or transforming

```python
# ✅ Good
try:
    user = db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise ValueError(f"User {user_id} not found")
except Exception as e:
    logger.error(f"Failed to get user {user_id}: {e}")
    raise HTTPException(status_code=500, detail=str(e))

# ❌ Bad
try:
    user = db.query(User).filter(User.user_id == user_id).first()
except:
    pass  # Silent failure
```

#### Database Sessions
- **Use dependency injection:** FastAPI's `Depends(get_db)`
- **Always commit or rollback:** Use try/except/finally or context managers
- **No session leaks:** Ensure sessions are closed

```python
# ✅ Good
@router.get("/users/{user_id}")
async def get_user(
    user_id: UUID,
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

# ❌ Bad
@router.get("/users/{user_id}")
async def get_user(user_id: UUID):
    db = Session()  # Manual session, not managed
    user = db.query(User).filter(User.user_id == user_id).first()
    # Session never closed
```

## General Principles

### 1. Code Organization

#### File Structure
- **One class/function per file:** For large modules
- **Group related functionality:** Keep related code together
- **Clear naming:** Files and directories should clearly indicate purpose

```
✅ Good structure:
src/
  auth/
    token-validator.ts
    session-manager.ts
    exchange-handler.ts
  clients/
    l4a-client.ts
    graph-client.ts
    base-client.ts

❌ Bad structure:
src/
  stuff.ts  # Everything in one file
```

#### Module Boundaries
- **Clear imports:** Only import what you need
- **No circular dependencies:** Design to avoid circular imports
- **Explicit exports:** Use `export` keyword, avoid default exports where possible

### 2. Naming Conventions

#### Variables and Functions
- **camelCase** for variables and functions (TypeScript)
- **snake_case** for variables and functions (Python)
- **Descriptive names:** `getUserProfile()` not `get()`
- **Boolean prefixes:** `isActive`, `hasPermission`, `canRead`

```typescript
// ✅ Good
const isAuthenticated = checkAuth();
const userProfile = await getUserProfile(userId);
const hasPermission = user.permissions.includes('roles.read');

// ❌ Bad
const auth = checkAuth();
const up = await get(userId);
const perm = user.permissions.includes('roles.read');
```

#### Classes and Types
- **PascalCase** for classes and types
- **Descriptive names:** `UserProfile`, `AccessProfile`, `GraphClient`

#### Constants
- **UPPER_SNAKE_CASE** for constants
- **Group related constants:** Use objects or enums

```typescript
// ✅ Good
const MAX_RETRIES = 3;
const DEFAULT_TIMEOUT = 5000;

// Or grouped
const CONFIG = {
  MAX_RETRIES: 3,
  DEFAULT_TIMEOUT: 5000,
} as const;
```

### 3. Documentation

#### Code Comments
- **Why, not what:** Comments should explain why, not what
- **JSDoc/Type hints:** Use JSDoc (TypeScript) or docstrings (Python)
- **Keep comments up to date:** Remove outdated comments

```typescript
// ✅ Good
/**
 * Validates Microsoft Entra ID token using JWKS.
 * 
 * This is L3 Gateway's exclusive responsibility per SAD.
 * L4 services must never validate Entra tokens.
 * 
 * @param token JWT token from Entra ID
 * @returns Decoded token claims
 * @throws Error if token is invalid or expired
 */
export async function validateToken(token: string): Promise<TokenClaims> {
  // ...
}

// ❌ Bad
// Validates token
function validateToken(token: string) {
  // ...
}
```

#### README Files
- **Every service/module** should have a README
- **Include:** Purpose, setup, usage examples, configuration
- **Keep updated:** Update README when code changes

### 4. Error Handling

#### Error Types
- **Use appropriate error types:** Don't use generic `Error` everywhere
- **Include context:** Error messages should help debugging
- **Don't expose internals:** Don't leak implementation details

```typescript
// ✅ Good
throw new GatewayError(
  `Failed to sync identity: ${error instanceof Error ? error.message : 'Unknown error'}`,
  500
);

// ❌ Bad
throw new Error(error.stack); // Exposes internal details
```

#### Logging
- **Structured logging:** Use structured log format (JSON)
- **Appropriate levels:** `error`, `warn`, `info`, `debug`
- **Include context:** Correlation IDs, user IDs, request IDs

```typescript
// ✅ Good
logger.error('Identity sync failed', {
  userId: user.userId,
  correlationId: request.correlationId,
  error: error.message,
});

// ❌ Bad
console.log('Error'); // No context
```

### 5. Testing

#### Test Structure
- **Unit tests:** Test individual functions in isolation
- **Integration tests:** Test service interactions
- **Test naming:** `describe('functionName', () => { it('should do X', ...) })`

#### Test Principles
- **Arrange-Act-Assert:** Clear test structure
- **Test edge cases:** Not just happy path
- **Mock external dependencies:** Don't call real APIs in tests
- **Fast tests:** Unit tests should run quickly

```typescript
// ✅ Good
describe('validateToken', () => {
  it('should validate a valid token', async () => {
    // Arrange
    const token = createValidToken();
    
    // Act
    const claims = await validateToken(token);
    
    // Assert
    expect(claims.oid).toBeDefined();
    expect(claims.email).toBeDefined();
  });
  
  it('should throw error for expired token', async () => {
    // Arrange
    const expiredToken = createExpiredToken();
    
    // Act & Assert
    await expect(validateToken(expiredToken)).rejects.toThrow();
  });
});
```

### 6. Security

#### Input Validation
- **Validate all inputs:** Never trust user input
- **Use schemas:** Pydantic (Python), Zod (TypeScript)
- **Sanitize output:** Prevent XSS, SQL injection, etc.

```python
# ✅ Good
from pydantic import BaseModel, Field, validator

class UserUpdateRequest(BaseModel):
    email: str = Field(..., regex=r'^[^@]+@[^@]+\.[^@]+$')
    department: Optional[str] = Field(None, max_length=200)
    
    @validator('email')
    def validate_email(cls, v):
        if not v or '@' not in v:
            raise ValueError('Invalid email format')
        return v.lower()
```

#### Secrets Management
- **Never commit secrets:** Use environment variables or Key Vault
- **No hardcoded credentials:** All credentials from configuration
- **Rotate secrets:** Regular secret rotation policy

### 7. Performance

#### Database Queries
- **Use indexes:** Query on indexed columns
- **Avoid N+1 queries:** Use joins or batch loading
- **Limit results:** Always use pagination for large datasets

```python
# ✅ Good
users = db.query(User).filter(User.department == dept).limit(100).offset(0).all()

# ❌ Bad
users = db.query(User).all()  # Loads all users
```

#### Caching
- **Cache expensive operations:** API calls, database queries
- **Set appropriate TTL:** Don't cache forever
- **Invalidate on updates:** Clear cache when data changes

#### Async Operations
- **Use async for I/O:** Database, API calls, file operations
- **Don't block:** Never use blocking operations in async code
- **Parallelize:** Use `Promise.all()` or `asyncio.gather()`

### 8. Git Workflow

#### Commit Messages
- **Clear and descriptive:** Explain what and why
- **Conventional commits:** `feat:`, `fix:`, `docs:`, `refactor:`
- **Reference issues:** Link to tickets or issues

```
✅ Good:
feat(auth): add Microsoft Graph API integration for user profile
fix(gateway): correct S2S token generation for admin endpoints
docs(architecture): document identity sync flow with Graph API

❌ Bad:
update
fix
changes
```

#### Branch Strategy
- **Feature branches:** `feature/identity-sync-graph`
- **Bug fixes:** `fix/session-expiration`
- **Documentation:** `docs/architecture-organization`
- **Main branch:** Always deployable, protected

#### Code Review
- **Required for main:** All PRs to main require review
- **Review checklist:** Security, performance, tests, documentation
- **Constructive feedback:** Focus on code, not person

## Code Review Checklist

Before merging, ensure:

- [ ] Code follows language-specific conventions
- [ ] All functions have type hints/annotations
- [ ] Error handling is appropriate
- [ ] Tests are included and passing
- [ ] Documentation is updated
- [ ] No secrets or credentials in code
- [ ] Follows architecture principles (SAD)
- [ ] No direct database access from L2/L3
- [ ] No upstream API calls from L4a (only via L4b)
- [ ] S2S authentication for internal endpoints
- [ ] Audit logging for security-sensitive operations

## Devlogs

After completing a significant feature or release, write a brief devlog in `docs/devlogs/`. Devlogs capture architectural decisions, trade-offs, lessons learned, and implementation notes that might be useful for future reference.

Format: `docs/devlogs/YYYY-MM-DD-<slug>.md`

Each devlog should include:
1. **What was built** — concise description of the feature/change.
2. **Architecture decisions** — key design choices and why.
3. **Trade-offs** — what was deferred, what shortcuts were taken, what needs follow-up.
4. **Files changed** — summary of layers/files touched (not exhaustive).
5. **Lessons learned** — anything surprising or worth remembering.

## AI-Assisted Development

This project is developed with AI coding assistants (Cursor / Claude). Project-wide rules for AI agents are maintained in `.cursorrules` at the repo root. These rules are automatically loaded by Cursor and encode the architecture constraints, routing rules, new-feature checklist, and common gotchas that agents must follow.

For implementation-specific rules that agents should check before generating code, see also: [`docs/architecture/_drawer/agent-implementation-rules.md`](../_drawer/agent-implementation-rules.md).

## Related Documentation

- [Design Principles](./design-principles.md) - High-level design guidelines
- [System Architecture Design](../SAD.md) - Architecture overview
- [Module Network](../core-boundary/module-network.md) - Communication rules
- [Agent Implementation Rules](../_drawer/agent-implementation-rules.md) - Rules for AI-generated code

