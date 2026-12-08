import bcrypt from "bcryptjs";
import { z } from "zod";
import { route, parseBody, ok, zName } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { User } from "@/models";
import { ROLES } from "@/lib/constants";
import { zPassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: zName,
  email: z.string().trim().toLowerCase().email("is not a valid email"),
  role: z.enum(ROLES),
  password: zPassword,
});

export const GET = route(async () => {
  await requireUser("owner");
  const users = await User.find().sort({ active: -1, role: -1, name: 1 }).lean();
  return ok({
    users: users.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      active: u.active,
      lastLoginAt: u.lastLoginAt ?? null,
      createdAt: u.createdAt,
    })),
  });
});

export const POST = route(async (req) => {
  await requireUser("owner");
  const { password, ...data } = await parseBody(req, schema);
  const u = await User.create({ ...data, passwordHash: await bcrypt.hash(password, 10) });
  return ok({ user: { id: String(u._id) } }, { status: 201 });
});
