import { IsEmail, IsString, MinLength, IsOptional, IsUUID } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @IsOptional()
  name?: string;

  /**
   * Invite code shared by the org owner.
   * Determines role automatically: admin invite code → Admin, viewer invite code → Viewer.
   * If omitted, account is created with no org (Owner role for first-time setup).
   */
  @IsUUID()
  @IsOptional()
  inviteCode?: string;
}
