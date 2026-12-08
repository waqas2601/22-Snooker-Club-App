import bcrypt from "bcryptjs";
import { z } from "zod";
import { route, parseBody, ok, objectId, zName } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { User } from "@/models";
import { ROLES } from "@/lib/constants";
import { zPassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: zName.optional(),
  email: z.string().trim().toLowerCase().email("is not a valid email").optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  password: zPassword.optional(),
});

export const PATCH = route(async (req, { params }) => {
  const me = await requireUser("owner");
  const id = objectId(params.id, "Staff member");
  const data = await parseBody(req, schema);
  const user = await User.findById(id).select("+passwordHash");
  if (!user) throw new ApiError(404, "Staff member not found.");

  const isSelf = String(user._id) === me.id;
  if (isSelf && (data.active === false || (data.role && data.role !== "owner"))) {
    throw new ApiError(400, "You can't remove your own owner access. Ask another owner to do it.");
  }
  const losingOwner = user.role === "owner" && user.active && (data.active === false || (data.role && data.role !== "owner"));
  if (losingOwner && (await User.countDocuments({ role: "owner", active: true })) <= 1) {
    throw new ApiError(400, "The club needs at least one active owner.");
  }

  let bump = false;
  if (data.name !== undefined) user.name = data.name;
  if (data.email !== undefined) user.email = data.email;
  if (data.role !== undefined && data.role !== user.role) {
    user.role = data.role;
    bump = true;
  }
  if (data.active !== undefined && data.active !== user.active) {
    user.active = data.active;
    bump = true;
  }
  if (data.password) {
    user.passwordHash = await bcrypt.hash(data.password, 10);
    bump = true;
  }
  if (bump && !isSelf) user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs them out
  await user.save();
  return ok({ ok: true });
});
