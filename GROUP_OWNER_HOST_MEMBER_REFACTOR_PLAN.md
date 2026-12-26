# Group Owner-Host-Member Refactor Plan

## 0. Goal

Refactor Travel Group Module from the current model:

```text
hostId + members[]
```

to the requested hierarchy:

```text
owner + hostMembers[] + groupMembers[]
```

This plan is intentionally written before coding. It defines the target domain, API behavior, service changes, validation changes, data consistency rules, test matrix, and self-review results.

## 1. Current State

Current implemented schema:

```js
{
  name,
  inviteCode,
  status,
  hostId,
  members: [
    {
      userId,
      name,
      lat,
      lng,
      accuracy,
      battery,
      isGhost,
      lastSeen,
      joinedAt
    }
  ]
}
```

Current service behavior:

- Exactly one host is represented by `hostId`.
- Everyone, including host, is stored inside `members[]`.
- Role is derived by comparing `member.userId` with `hostId`.
- Invite code is only shown to the current host.
- Ghost Mode masks `lat/lng` for other viewers.
- All 11 APIs are implemented and have passed real MongoDB E2E checks.

## 2. Target Domain Model

Target schema should follow the hierarchy requested by the team:

```js
{
  name,
  status,
  owner: Participant,
  inviteCode,
  hostMembers: [Participant],
  groupMembers: [Participant]
}
```

Participant:

```js
{
  userId,
  name,
  location: {
    lat,
    lng,
    updatedAt
  },
  accuracy,
  battery,
  isGhost,
  joinedAt,
  lastSeen
}
```

Important refinement from the pasted schema:

- Keep `location.lat/lng/updatedAt` nested as requested.
- Keep `accuracy`, `battery`, and `lastSeen` because the existing API spec requires them.
- Do not add `role` or `status` inside participant documents.
- Do not store kicked/left status. Kick/leave removes the participant from the group.

## 3. Role Definitions

Owner:

- Exactly one per group.
- Highest authority.
- Created when group is created.
- Can manage group, manage hosts, reset invite code, delete group.
- Can update own location and use Ghost Mode.
- Should be considered a group participant for viewing/details/location purposes.

Host:

- Zero or more users in `hostMembers[]`.
- Administrative users below owner.
- Can update group, kick normal members, reset invite code, and possibly promote/demote hosts depending on final rule.
- Can update own location and use Ghost Mode.

Member:

- Users in `groupMembers[]`.
- Can view group, update own location, use Ghost Mode, leave group.
- Cannot modify group or membership beyond leaving.

## 4. Permission Policy To Implement

Because the existing 11 APIs were designed around one Host, the refactor needs a deterministic mapping.

Recommended policy:

| API | Owner | Host | Member |
|---|---:|---:|---:|
| POST /api/groups | Yes | Yes | Yes |
| PUT /api/groups/:groupId | Yes | Yes | No |
| POST /api/groups/join | Yes | Yes | Yes |
| GET /api/groups | Yes | Yes | Yes |
| GET /api/groups/:groupId | Yes | Yes | Yes |
| PUT /api/groups/:groupId/location | Yes | Yes | Yes |
| POST /api/groups/:groupId/leave | Conditional | Yes | Yes |
| DELETE /api/groups/:groupId/members/:userId | Yes | Yes, but normal members only | No |
| PUT /api/groups/:groupId/host | Yes | No by default |
| POST /api/groups/:groupId/code/reset | Yes | Yes |
| DELETE /api/groups/:groupId | Yes only |

Why this policy:

- Owner is the only truly irreversible authority for delete group and host management.
- Host can moderate normal members, but cannot remove owner or other hosts unless the team explicitly wants that.
- Existing endpoint `PUT /api/groups/:groupId/host` can become "promote/demote/replace host" only if request body is clarified. To preserve current API shape, use it as "set host list action" with a narrow MVP behavior described below.

## 5. Transfer Host API Contract Decision

Current endpoint:

```http
PUT /api/groups/:groupId/host
{ "newHostId": "..." }
```

In the new hierarchy, there can be multiple hosts. The phrase "transfer host" no longer maps cleanly to a single-host model.

Plan for backward-compatible MVP:

- `newHostId` must already be in `groupMembers[]`.
- Only owner can call this endpoint.
- The target user is moved from `groupMembers[]` to `hostMembers[]`.
- Existing hosts remain hosts.
- This endpoint becomes "promote member to host".

Default decision if the team gives no further clarification:

```text
Implement option 1: promote one normal member to host while keeping existing hosts.
```

This is the least destructive interpretation because it never removes an existing manager and fits the requested `hostMembers[]` array model.

Future explicit endpoints can be added later:

- `POST /api/groups/:groupId/hosts`
- `DELETE /api/groups/:groupId/hosts/:userId`
- `PUT /api/groups/:groupId/owner`

But those are not part of this refactor because the task is not to add APIs.

## 6. Leave Rules

Owner:

- Owner cannot leave if there are any other participants.
- Owner leaving as the last participant deletes the group.
- Future owner-transfer endpoint is needed for a complete owner lifecycle, but not part of the 11 API paths.

Host:

- Host can leave.
- Leaving removes them from `hostMembers[]`.
- If no owner issue exists, group remains alive.

Member:

- Member can leave.
- Leaving removes them from `groupMembers[]`.

Last participant rule:

- If owner is the only remaining participant and owner leaves, hard delete group.
- If somehow group has no owner, schema validation should reject that state.

## 7. Kick Rules

Owner:

- Can remove users from `hostMembers[]` or `groupMembers[]`.
- Cannot kick themselves via member removal endpoint.

Host:

- Can remove users from `groupMembers[]`.
- Cannot remove owner.
- Cannot remove another host.
- Cannot remove themselves via kick endpoint; they should use leave endpoint.

Member:

- Cannot remove anyone.

Kicked users immediately lose access because they are removed from both role arrays.

## 8. Join Rules

When a user joins via invite code:

- User must not be owner.
- User must not already be in `hostMembers[]`.
- User must not already be in `groupMembers[]`.
- New user is pushed into `groupMembers[]`.

Duplicate membership must be impossible across all three participant buckets.

## 9. Ghost Mode Rules

Ghost Mode must apply to all participant types:

- Owner still sends location.
- Host still sends location.
- Member still sends location.
- Other participants see `location.lat = null` and `location.lng = null` if the participant has `isGhost = true`.
- The participant always sees their own real coordinates.

Serializer must combine:

```text
owner + hostMembers[] + groupMembers[]
```

into one response `members[]` with derived role:

```text
Owner | Host | Member
```

Do not store role in DB.

## 10. Schema Refactor Details

Replace current `groupMemberSchema` with `groupParticipantSchema`:

```js
const groupParticipantSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: "User", required: true },
  name: { type: String, trim: true, default: "" },
  location: {
    lat: { type: Number, min: -90, max: 90, default: null },
    lng: { type: Number, min: -180, max: 180, default: null },
    updatedAt: { type: Date, default: null }
  },
  accuracy: { type: String, enum: ["weak", "medium", "strong", null], default: null },
  battery: { type: String, trim: true, maxlength: 20, default: null },
  isGhost: { type: Boolean, default: false },
  lastSeen: { type: Date, default: null },
  joinedAt: { type: Date, default: Date.now }
}, { _id: false });
```

New group fields:

```js
{
  name,
  inviteCode,
  status,
  owner: groupParticipantSchema,
  hostMembers: [groupParticipantSchema],
  groupMembers: [groupParticipantSchema]
}
```

Indexes:

```js
{ inviteCode: 1 } unique
{ "owner.userId": 1 }
{ "hostMembers.userId": 1 }
{ "groupMembers.userId": 1 }
{ "owner.userId": 1, status: 1, updatedAt: -1 }
{ "hostMembers.userId": 1, status: 1, updatedAt: -1 }
{ "groupMembers.userId": 1, status: 1, updatedAt: -1 }
```

Schema invariant hooks:

- Owner must exist.
- Owner must not appear in `hostMembers[]` or `groupMembers[]`.
- No user can appear in more than one bucket.
- Remove duplicate entries deterministically during validation.
- Preserve first occurrence when de-duplicating participants.
- Never silently move a participant between privilege buckets except through explicit service operations.

Hard validation:

- Do not allow save without `owner.userId`.
- Do not allow group with owner missing.

New hierarchy invariant:

```text
exactly one Owner
zero or more Hosts
zero or more Members
owner + hostMembers + groupMembers must contain at least one participant
```

The "at least one participant" invariant is implied by required owner, so no separate array-length validator is needed.

## 11. Service Refactor Details

Replace current helper functions:

```js
isGroupMember(group, userId)
isGroupHost(group, userId)
assertMember(group, userId)
assertHost(group, userId)
serializeMember(...)
serializeGroup(...)
```

with role-aware helpers:

```js
getParticipantRole(group, userId) -> "Owner" | "Host" | "Member" | null
isParticipant(group, userId)
isOwner(group, userId)
isHost(group, userId)
isManager(group, userId) // Owner or Host
assertParticipant(...)
assertOwner(...)
assertManager(...)
findParticipant(...)
serializeParticipant(...)
serializeGroup(...)
```

Helper behavior details:

- `getParticipantRole` checks owner first, then hosts, then members.
- `findParticipant` returns both `{ role, participant, bucket }`.
- `isManager` means Owner or Host.
- `assertOwner` is used for delete group and host promotion.
- `assertManager` is used for update group and reset invite code.
- `assertParticipant` is used for detail and location update.

`serializeGroup` should expose:

```js
{
  id,
  name,
  status,
  ownerId,
  viewerRole,
  memberCount,
  members: [
    { userId, name, role, location, accuracy, battery, isGhost, lastSeen, joinedAt }
  ],
  inviteCode // only if viewerRole is Owner or Host
}
```

## 12. API-by-API Refactor Plan

### POST /api/groups

Current:

- Creates `hostId` and `members[host]`.

Change:

- Creates `owner = buildParticipant(req.user)`.
- `hostMembers = []`.
- `groupMembers = []`.
- Creator is Owner, not Host.
- Response `viewerRole = "Owner"`.
- Include invite code because owner is manager.
- For backward compatibility, response may include `ownerId` but should not include `hostId`.

### PUT /api/groups/:groupId

Current:

- Only host can update name.

Change:

- Owner or Host can update name.
- Query must match:

```js
_id: groupId,
status: "Live",
$or: [
  { "owner.userId": actorId },
  { "hostMembers.userId": actorId }
]
```

### POST /api/groups/join

Current:

- Push to `members[]` if not already in members.

Change:

- Push to `groupMembers[]`.
- Atomic query must reject duplicates across all buckets:

```js
inviteCode,
status: "Live",
"owner.userId": { $ne: user._id },
"hostMembers.userId": { $ne: user._id },
"groupMembers.userId": { $ne: user._id }
```

Because these predicates are checked in the same atomic update that pushes the new participant, concurrent duplicate join attempts for the same user should still result in one success and the rest conflicts.

### GET /api/groups

Current:

- Find by `members.userId`.

Change:

Find groups where user is in any bucket:

```js
{
  status: "Live",
  $or: [
    { "owner.userId": userId },
    { "hostMembers.userId": userId },
    { "groupMembers.userId": userId }
  ]
}
```

### GET /api/groups/:groupId

Current:

- Any member can view.

Change:

- Any participant can view.
- Ghost masking across all participants.
- Derived roles in response.

### PUT /api/groups/:groupId/location

Current:

- Positional update in `members[]`.

Change:

Need update exactly one matching bucket.

Approach:

1. Try owner update:

```js
findOneAndUpdate({ _id, "owner.userId": userId }, { $set: owner location fields })
```

2. If no match, try host update with positional operator.
3. If no match, try member update with positional operator.
4. If still no match, load group and return 403/404.

This is three queries worst-case, but avoids brittle arrayFilters across multiple arrays and keeps update atomic for each bucket.

All location writes should set both:

```js
participant.location.updatedAt = now
participant.lastSeen = now
```

### POST /api/groups/:groupId/leave

Current:

- Host cannot leave if other members exist.
- Last member deletes group.

Change:

- If actor is Owner:
  - If total participant count is 1, delete group.
  - Otherwise return 409: owner must transfer/delete group before leaving.
- If actor is Host:
  - Pull from `hostMembers[]`.
- If actor is Member:
  - Pull from `groupMembers[]`.
- If last non-owner leaves, group remains with owner.

No endpoint in the current 11 APIs transfers owner. Therefore owner cannot leave a non-empty group without deleting it.

### DELETE /api/groups/:groupId/members/:userId

Current:

- Host can kick member from `members[]`, cannot kick self.

Change:

- Actor Owner:
  - Can remove target from hostMembers or groupMembers.
  - Cannot remove owner through this endpoint.
- Actor Host:
  - Can remove target only from groupMembers.
  - Cannot remove owner.
  - Cannot remove other hosts.
  - Cannot remove self through kick endpoint.
- Target user must be a current participant; otherwise return 404 after verifying actor permission.

### PUT /api/groups/:groupId/host

Current:

- Single-host transfer.

Change:

- Treat as promote member to host for backward compatibility.
- Only Owner can call.
- `newHostId` must be in `groupMembers[]`.
- Atomic update:

```js
$pull: { groupMembers: { userId: newHostId } }
$push: { hostMembers: participantData }
```

Problem:

- MongoDB cannot directly move an object between arrays in one simple update without pipeline update or two-step transaction.

Recommended implementation:

- Use a MongoDB aggregation pipeline update to move the matching participant atomically.
- Do not use two separate `$pull` then `$push` writes because a crash between them can lose the participant.
- Do not rely on transactions as the primary path because local/dev MongoDB may be standalone.

Pipeline outline:

```js
Group.findOneAndUpdate(
  {
    _id: groupId,
    "owner.userId": actorId,
    "groupMembers.userId": newHostId,
    "hostMembers.userId": { $ne: newHostId },
    "owner.userId": { $ne: newHostId }
  },
  [
    {
      $set: {
        hostMembers: {
          $concatArrays: [
            "$hostMembers",
            {
              $filter: {
                input: "$groupMembers",
                as: "member",
                cond: { $eq: ["$$member.userId", new ObjectId(newHostId)] }
              }
            }
          ]
        },
        groupMembers: {
          $filter: {
            input: "$groupMembers",
            as: "member",
            cond: { $ne: ["$$member.userId", new ObjectId(newHostId)] }
          }
        }
      }
    }
  ],
  { new: true }
)
```

This keeps promotion single-document and atomic.

### POST /api/groups/:groupId/code/reset

Current:

- Host resets code.

Change:

- Owner or Host can reset code.
- Atomic `findOneAndUpdate` with manager query.
- Unique index + retry on duplicate key.
- Invite code should only be returned to Owner/Host.

### DELETE /api/groups/:groupId

Current:

- Host can delete.

Change:

- Owner only can delete group.
- Hard delete.
- Host delete must return 403, not 404, once group existence is verified.

## 13. Data Migration Plan

Because this project is still in active development and no migration system exists, choose one of two paths:

### Option A: Development reset

If no production data exists:

- Replace schema.
- Existing groups created with old schema will not be compatible.
- Delete/reseed group documents manually if needed.

### Option B: Backward-compatible migration

If existing group data must be preserved:

Migration from old to new:

```text
owner = old member matching hostId, or fallback { userId: hostId }
hostMembers = []
groupMembers = old members except hostId
```

This treats old Host as new Owner.

Recommendation:

- For safety, implement runtime schema only now.
- Add a one-off migration script later if needed.
- Before coding, ask whether old group documents need to be preserved.

## 14. Validation Plan

Existing validation helper should be updated:

- Group name remains 3-100 chars to match current implementation and spec.
- Invite code unchanged.
- Location body still accepts top-level `lat`, `lng`, `accuracy`, `battery`, `isGhost`.
- Service maps top-level lat/lng into nested `location`.
- `newHostId` remains required ObjectId-like string; service performs ObjectId validation.

Add validation helper if needed:

```js
validateObjectIdParam(value, fieldName)
```

But avoid broad refactor unless useful.

## 15. API Response Contract Plan

Keep existing response shape as much as possible:

```js
{
  id,
  name,
  status,
  ownerId,
  viewerRole,
  memberCount,
  members,
  inviteCode // managers only
}
```

Member item:

```js
{
  userId,
  name,
  role: "Owner" | "Host" | "Member",
  location: { lat, lng, updatedAt },
  lat, // optional backward compatibility alias
  lng, // optional backward compatibility alias
  accuracy,
  battery,
  isGhost,
  lastSeen,
  joinedAt
}
```

Compatibility decision:

- Keep `lat` and `lng` top-level aliases for existing clients/tests.
- Also return nested `location` to match new schema.

## 16. Atomicity Plan

Operations safe as single-document atomic updates:

- update group name.
- join group.
- update location for a known bucket.
- kick member from a known bucket.
- reset invite code.
- delete group.
- promote member to host, if implemented with an aggregation pipeline update.

Operations that should not be implemented as two separate writes:

- promote member to host.

Preferred implementation:

- Use a single-document MongoDB aggregation pipeline update for `PUT /host`.
- The update must atomically append the selected `groupMembers[]` participant into `hostMembers[]` and remove that same participant from `groupMembers[]`.
- The query predicate must require owner authorization and target membership in `groupMembers[]`.

Do not use this unsafe sequence:

```text
1. $pull from groupMembers
2. $push into hostMembers
```

That sequence can lose a participant if the process crashes between writes.

Transactions are optional but not required for this refactor because all group membership state is stored in one MongoDB document.

## 17. Test Plan

Run real HTTP + MongoDB E2E covering:

1. Owner creates group.
2. Owner sees invite code.
3. Member joins by code.
4. Joined member does not receive invite code.
5. Duplicate join returns 409.
6. List groups works for owner, host, member.
7. Detail works for owner, host, member.
8. Outsider cannot view detail.
9. Owner updates name.
10. Host updates name after promotion.
11. Member cannot update name.
12. Owner promotes member to host.
13. Promoted host can reset code.
14. Old code is invalid.
15. Host cannot delete group.
16. Owner deletes group.
17. Host can kick normal member.
18. Host cannot kick owner.
19. Host cannot kick another host.
20. Owner can remove host.
21. Owner cannot kick self through member endpoint.
22. Owner cannot leave while others remain.
23. Owner leaving as last participant deletes group.
24. Host/member location updates write nested location.
25. Ghost Mode masks location for other participants.
26. Ghost user sees own location.
27. Concurrent duplicate join creates one membership only.
28. Concurrent promote same member to host results in one host entry and no duplicate.

## 18. Files To Modify

Expected files:

- `src/models/group.model.js`
- `src/services/group/group.service.js`
- `src/controllers/group.controller.js` only if response wording/status changes are needed.
- `src/helpers/validation.helper.js` only if ObjectId helper or location output contract changes are needed.

Expected files not to change:

- Auth middleware.
- Authorization middleware.
- Existing non-group modules.

## 19. Backward Compatibility Risks

Breaking changes:

- `hostId` field becomes `owner.userId` and `hostMembers[]`.
- `members[]` is no longer persisted as one array.
- Some clients may expect `hostId` in response.

Mitigation:

- Response should include `ownerId`.
- Optionally include `hostIds` and `managerIds`.
- Keep `members[]` in response as combined derived list.
- Keep top-level `lat/lng` aliases in member response.

## 20. Open Decision Before Coding

One decision should be confirmed:

Should `PUT /api/groups/:groupId/host` be interpreted as:

1. Promote one normal member to host while keeping existing hosts.
2. Replace the entire host list with exactly one host.
3. Transfer owner-like authority.

Recommended answer: option 1, because the new model supports multiple hosts and the endpoint only provides `newHostId`.

If the team does not answer, implement option 1 as the safest interpretation.

## 21. Self-Review Pass 1

Finding: Initial idea copied the pasted schema too literally and would drop `accuracy`, `battery`, `lastSeen` required by the existing API spec.

Fix: Target participant schema keeps nested `location` but also keeps `accuracy`, `battery`, `lastSeen`.

Finding: Existing `PUT /host` endpoint is semantically ambiguous under multiple hosts.

Fix: Plan defines backward-compatible interpretation as "promote member to host" and restricts it to Owner.

Finding: Owner leave behavior was unclear.

Fix: Owner cannot leave while others remain; owner leaving alone deletes group. This avoids ownerless groups without adding new owner-transfer API.

## 22. Self-Review Pass 2

Finding: Host kick permissions could become privilege escalation if host can remove other hosts or owner.

Fix: Host can kick normal members only. Owner can remove hosts/members. Nobody can kick themselves via kick endpoint.

Finding: Invite code visibility could leak to normal members.

Fix: Keep current reviewed rule: only managers, Owner or Host, receive invite code.

Finding: Moving participant from member to host can create duplicate or lose participant during races if implemented as two writes.

Fix: Plan now requires a single-document aggregation pipeline update. Do not use transaction-first or two-step fallback for this operation.

## 23. Self-Review Pass 3

Finding: Querying "my groups" across three buckets may be slower without indexes.

Fix: Add indexes for owner, hostMembers, groupMembers with status and updatedAt.

Finding: Response shape could break existing FE if `lat/lng` move under `location`.

Fix: Response should include both nested `location` and top-level `lat/lng` aliases for now.

Finding: Current spec says exactly one Host, while new requested model allows many hosts.

Fix: Plan explicitly treats new owner-host-member hierarchy as replacing the previous single-host rule. New invariant becomes exactly one Owner, zero or more Hosts, zero or more Members.

## 24. Self-Review Pass 4

Finding: Section 16 originally contradicted Section 12 by recommending transaction-first promotion.

Fix: Section 16 now consistently requires aggregation pipeline update for host promotion. Transactions are not required because the move is within one document.

Finding: The final verdict originally sounded blocked on team confirmation.

Fix: The plan now treats option 1 as the default implementation if the team gives no further clarification.

## 25. Final Plan Verdict

This plan is detailed enough to implement safely.

It covers:

- target schema
- role semantics
- permission matrix
- all 11 APIs
- validation
- migration choices
- atomicity concerns
- ghost behavior
- invite code visibility
- test matrix
- backward compatibility

Default implementation assumption:

```text
PUT /api/groups/:groupId/host promotes a normal member to host.
```

If the team gives a different interpretation, update this plan before coding. Otherwise, this plan is ready to implement.
