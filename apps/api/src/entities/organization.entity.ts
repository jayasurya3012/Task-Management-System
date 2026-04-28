import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  BeforeInsert,
} from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

@Entity('organizations')
export class Organization {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 255 })
  name!: string;

  @Column({ name: 'parent_id', nullable: true, type: 'uuid' })
  parentId!: string | null;

  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId!: string;

  /** Share this code with people who should join as Admin */
  @Column({ name: 'admin_invite_id', type: 'uuid', nullable: true, unique: true })
  adminInviteId!: string | null;

  /** Share this code with people who should join as Viewer */
  @Column({ name: 'viewer_invite_id', type: 'uuid', nullable: true, unique: true })
  viewerInviteId!: string | null;

  @ManyToOne(() => Organization, (org) => org.children, { nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent!: Organization | null;

  @OneToMany(() => Organization, (org) => org.parent)
  children!: Organization[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @BeforeInsert()
  generateInviteCodes(): void {
    this.adminInviteId  = this.adminInviteId  ?? uuidv4();
    this.viewerInviteId = this.viewerInviteId ?? uuidv4();
  }
}
