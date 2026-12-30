import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
export const fire = internalMutation({
  args: { ticketId: v.id("tickets") },
  handler: async (ctx, a) => {
    const t = await ctx.db.get(a.ticketId);
    if (t)
      await ctx.db.patch(t._id, {
        firedAt: Date.now(),
        lateMs: Date.now() - t.fireAt,
      });
  },
});
