import { v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { getCurrentUser, getActiveUser, requireRole, createAuditLog } from "./helpers";

const roleValidator = v.union(v.literal("Admin"), v.literal("BoardMember"), v.literal("Staff"));

// The caller's own record (active or not), so the UI can show "Waiting for access".
export const getCurrent = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    return user;
  },
});

// Runs on sign-in. Identity comes from the verified Clerk session, never the browser.
// 1. Already linked: record the login.
// 2. An Admin added this person (unclaimed record with the same verified email):
//    link it, keeping the role and status the Admin chose.
// 3. Otherwise: create an inactive Board Member who sees "Waiting for access"
//    until an Admin activates them.
export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("UNAUTHORIZED");
    const now = Date.now();

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { lastLoginAt: now, updatedAt: now });
      return existing._id;
    }

    const email = identity.email ?? "";
    if (email && identity.emailVerified !== false) {
      const unclaimed = (
        await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", email))
          .take(10)
      ).filter((u) => u.clerkId === "");
      if (unclaimed.length === 1) {
        await ctx.db.patch(unclaimed[0]._id, {
          clerkId: identity.subject,
          lastLoginAt: now,
          updatedAt: now,
        });
        await createAuditLog(ctx, unclaimed[0]._id, "Login", "users", unclaimed[0]._id, "Linked Clerk login to existing user");
        return unclaimed[0]._id;
      }
    }

    const userId = await ctx.db.insert("users", {
      clerkId: identity.subject,
      name: identity.name ?? identity.givenName ?? (email || "New user"),
      email,
      avatarUrl: identity.pictureUrl,
      role: "BoardMember",
      isActive: false,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await createAuditLog(ctx, userId, "Create", "users", userId, "User created via Clerk login (inactive)");

    return userId;
  },
});

export const get = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    if (!(await getActiveUser(ctx))) return null;
    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("USER_NOT_FOUND");
    return user;
  },
});

export const list = query({
  args: {
    role: v.optional(v.string()),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!(await getActiveUser(ctx))) return [];

    let users;
    if (args.role) {
      users = await ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", args.role as any))
        .collect();
    } else {
      users = await ctx.db.query("users").collect();
    }

    if (args.status !== undefined) {
      const isActive = args.status === "active";
      users = users.filter((u) => u.isActive === isActive);
    }

    return users;
  },
});

// Admin adds someone ahead of their first sign-in; the record links to their
// Clerk login when they sign in with the same verified email.
export const create = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    role: roleValidator,
    avatar: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await getCurrentUser(ctx);
    requireRole(currentUser.role, ["Admin"]);

    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      clerkId: "",
      name: args.name,
      email: args.email,
      avatarUrl: args.avatar,
      role: args.role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    await createAuditLog(ctx, currentUser._id, "Create", "users", userId, `Created user ${args.name}`);

    return userId;
  },
});

export const update = mutation({
  args: {
    userId: v.id("users"),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    role: v.optional(roleValidator),
    avatar: v.optional(v.string()),
    phone: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    title: v.optional(v.string()),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await getCurrentUser(ctx);
    const { userId, ...fields } = args;
    const isAdmin = currentUser.role === "Admin";

    // Non-admin can only update own profile
    if (!isAdmin && currentUser._id !== userId) {
      throw new Error("OWN_PROFILE_ONLY");
    }
    // Role and activation are Admin-only
    if (!isAdmin && (fields.role !== undefined || fields.status !== undefined)) {
      throw new Error("FORBIDDEN");
    }

    const existing = await ctx.db.get(userId);
    if (!existing) throw new Error("USER_NOT_FOUND");

    // Admins can't remove their own admin access
    if (
      currentUser._id === userId &&
      ((fields.role !== undefined && fields.role !== existing.role) ||
        (fields.status !== undefined && fields.status !== "active"))
    ) {
      throw new Error("CANNOT_CHANGE_OWN_ACCESS");
    }

    const updates: Record<string, any> = { updatedAt: Date.now() };
    if (fields.name !== undefined) updates.name = fields.name;
    if (fields.email !== undefined) updates.email = fields.email;
    if (fields.role !== undefined) updates.role = fields.role;
    if (fields.avatar !== undefined) updates.avatarUrl = fields.avatar;
    if (fields.avatarUrl !== undefined) updates.avatarUrl = fields.avatarUrl;
    if (fields.phone !== undefined) updates.phone = fields.phone;
    if (fields.title !== undefined) updates.title = fields.title;
    if (fields.status !== undefined) updates.isActive = fields.status === "active";

    await ctx.db.patch(userId, updates);
    await createAuditLog(ctx, currentUser._id, "Update", "users", userId, "Updated user profile");
  },
});

export const remove = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const currentUser = await getCurrentUser(ctx);
    requireRole(currentUser.role, ["Admin"]);
    if (args.userId === currentUser._id) throw new Error("CANNOT_DELETE_SELF");

    const existing = await ctx.db.get(args.userId);
    if (!existing) throw new Error("USER_NOT_FOUND");

    await ctx.db.delete(args.userId);
    await createAuditLog(ctx, currentUser._id, "Delete", "users", args.userId, `Deleted user ${existing.name}`);
  },
});

// Bootstrap the first Admin in a fresh deployment. Not callable from the browser;
// run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateAdmin '{"email":"you@yourorg.org"}' --prod
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("users").take(1000)).filter(
      (u) => u.email.toLowerCase() === args.email.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    await ctx.db.patch(matches[0]._id, { role: "Admin", isActive: true, updatedAt: Date.now() });
    return matches[0]._id;
  },
});
