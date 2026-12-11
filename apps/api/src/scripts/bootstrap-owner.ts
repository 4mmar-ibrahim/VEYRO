import { PrismaClient, UserRole } from "@prisma/client";
import { hashPassword } from "../modules/auth/password.util";

interface BootstrapArgs {
  email?: string;
  password?: string;
  nameEn?: string;
  nameAr?: string;
  handle?: string;
}

function parseCliArgs(argv: string[]): BootstrapArgs {
  const args: BootstrapArgs = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!flag || !value || value.startsWith("--")) continue;
    if (flag === "--email") {
      args.email = value;
      i++;
    } else if (flag === "--password") {
      args.password = value;
      i++;
    } else if (flag === "--name" || flag === "--name-en") {
      args.nameEn = value;
      i++;
    } else if (flag === "--name-ar") {
      args.nameAr = value;
      i++;
    } else if (flag === "--handle") {
      args.handle = value;
      i++;
    }
  }
  return args;
}

export async function runOwnerBootstrap(override?: BootstrapArgs) {
  const cli = parseCliArgs(process.argv.slice(2));
  const rawEmail = (
    override?.email ??
    cli.email ??
    process.env.VEYRO_BOOTSTRAP_OWNER_EMAIL ??
    ""
  )
    .trim()
    .toLowerCase();
  const rawPassword =
    override?.password ??
    cli.password ??
    process.env.VEYRO_BOOTSTRAP_OWNER_PASSWORD ??
    "";
  const nameEn = (
    override?.nameEn ??
    cli.nameEn ??
    process.env.VEYRO_BOOTSTRAP_OWNER_NAME_EN ??
    "Platform Owner"
  ).trim();
  const nameAr = (
    override?.nameAr ??
    cli.nameAr ??
    process.env.VEYRO_BOOTSTRAP_OWNER_NAME_AR ??
    nameEn
  ).trim();

  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    throw new Error(
      "Valid Owner email is required via VEYRO_BOOTSTRAP_OWNER_EMAIL or --email.",
    );
  }

  const minPasswordLen = process.env.NODE_ENV === "production" ? 12 : 8;
  if (!rawPassword || rawPassword.length < minPasswordLen) {
    throw new Error(
      `Owner bootstrap password must be at least ${minPasswordLen} characters via VEYRO_BOOTSTRAP_OWNER_PASSWORD or --password.`,
    );
  }

  const rawHandle = (
    override?.handle ??
    cli.handle ??
    process.env.VEYRO_BOOTSTRAP_OWNER_HANDLE ??
    `@${(rawEmail.split("@")[0] ?? "owner").replace(/[^a-z0-9._-]/g, "")}.owner`
  )
    .trim()
    .toLowerCase();
  const handle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;

  const prisma = new PrismaClient();
  try {
    const passwordHash = await hashPassword(rawPassword);
    const initials =
      nameEn
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("") || "OW";

    const existingByEmail = await prisma.user.findUnique({
      where: { email: rawEmail },
    });

    if (existingByEmail && existingByEmail.role !== UserRole.owner) {
      throw new Error(
        `Email ${rawEmail} belongs to an existing non-owner account (${existingByEmail.role}). Refusing implicit privilege escalation.`,
      );
    }

    const otherOwners = await prisma.user.count({
      where: {
        role: UserRole.owner,
        active: true,
        ...(existingByEmail ? { id: { not: existingByEmail.id } } : {}),
      },
    });

    if (!existingByEmail && otherOwners > 0 && !process.argv.includes("--allow-additional")) {
      throw new Error(
        "An active Owner already exists. Re-run with --allow-additional to provision another Owner explicitly.",
      );
    }

    const ownerUser = existingByEmail
      ? await prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            displayNameEn: nameEn,
            displayNameAr: nameAr,
            passwordHash,
            passwordUpdatedAt: new Date(),
            active: true,
            suspendedAt: null,
            suspendedReasonEn: null,
            suspendedReasonAr: null,
          },
        })
      : await prisma.user.create({
          data: {
            role: UserRole.owner,
            displayNameEn: nameEn,
            displayNameAr: nameAr,
            handle,
            email: rawEmail,
            passwordHash,
            passwordUpdatedAt: new Date(),
            avatarInitials: initials,
            governorateEn: "Cairo",
            governorateAr: "القاهرة",
            summaryHintEn: "Bootstrapped Platform Owner",
            summaryHintAr: "مالك المنصة المهيأ",
            active: true,
          },
        });

    await prisma.auditEvent.create({
      data: {
        actorUserId: ownerUser.id,
        actorRole: UserRole.owner,
        action: "owner.bootstrapped",
        targetType: "user",
        targetId: ownerUser.id,
        summaryEn: `Owner account bootstrapped explicitly (${rawEmail})`,
        summaryAr: `تمت تهيئة حساب المالك صراحة (${rawEmail})`,
      },
    });

    return ownerUser;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runOwnerBootstrap()
    .then((user) => {
      console.log(
        `VEYRO Owner bootstrap succeeded: id=${user.id} email=${user.email} handle=${user.handle}`,
      );
    })
    .catch((err) => {
      console.error(
        `VEYRO Owner bootstrap failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      process.exit(1);
    });
}
