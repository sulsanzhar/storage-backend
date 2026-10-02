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
    { email: "admin@storage.local", firstName: "Admin", lastName: "Storage", role: UserRole.ADMIN },
    { email: "user@storage.local", firstName: "Test", lastName: "User", role: UserRole.USER },
  ];

  for (const account of accounts) {
    if (!(await users.existsBy({ email: account.email }))) {
      await users.save(users.create({ ...account, passwordHash }));
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void dataSource.destroy());
