import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";
import type { UpdateProfileDto } from "./dto/update-profile.dto";
import { User } from "./entities/user.entity";

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly usersRepository: Repository<User>) {}

  async getById(id: string): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, "User not found");
    }
    return user;
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ email: email.toLowerCase() });
  }

  create(data: Pick<User, "email" | "passwordHash" | "firstName" | "lastName">): Promise<User> {
    return this.usersRepository.save(this.usersRepository.create(data));
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<User> {
    const user = await this.getById(id);

    if (dto.phone && dto.phone !== user.phone) {
      const phoneTaken = await this.usersRepository.existsBy({ phone: dto.phone });
      if (phoneTaken) {
        throw AppException.conflict(ErrorCode.USER_PHONE_TAKEN, "Phone number is already in use");
      }
    }

    this.usersRepository.merge(user, dto);
    return this.usersRepository.save(user);
  }
}
