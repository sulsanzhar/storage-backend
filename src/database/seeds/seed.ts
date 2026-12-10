import * as argon2 from "argon2";
import { User } from "../../modules/users/entities/user.entity";
import { UserRole } from "../../modules/users/enums/user-role.enum";
import dataSource from "../data-source";

// Local development data only. Never run against production.
async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const passwordHash = await argon2.hash("Password123!");

  const accounts = [
    {
      email: "admin@storage.local",
      firstName: "Admin",
      lastName: "Storage",
      phone: "+77009990000",
      phoneVerified: true,
      role: UserRole.ADMIN,
    },
    {
      email: "user@storage.local",
      firstName: "Test",
      lastName: "User",
      phone: "+77012345678",
      phoneVerified: true,
      role: UserRole.USER,
    },
    {
      email: "owner@storage.local",
      firstName: "Erlan",
      lastName: "Akhmetov",
      phone: "+77015555678",
      phoneVerified: true,
      role: UserRole.USER,
    },
    {
      email: "moderator@storage.local",
      firstName: "Dana",
      lastName: "Omarova",
      phone: "+77001112233",
      phoneVerified: true,
      role: UserRole.MODERATOR,
    },
    {
      email: "support@storage.local",
      firstName: "Storage",
      lastName: "Support",
      phone: "+77000000001",
      phoneVerified: true,
      role: UserRole.SUPPORT,
    },
  ];

  for (const account of accounts) {
    if (!(await users.existsBy({ email: account.email }))) {
      await users.save(users.create({ ...account, passwordHash, termsAcceptedAt: new Date() }));
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void dataSource.destroy());
