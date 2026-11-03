import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('uploads')
export class Upload {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 255 })
  filename: string;

  @Column({ length: 255 })
  originalName: string;

  @Column({ length: 50 })
  mimetype: string;

  @Column()
  size: number;

  @Column({ nullable: true, length: 500 })
  url: string;

  @Column({ nullable: true, length: 500 })
  path: string;

  @Column({ length: 50 })
  type: string; // image, video, audio, document, other

  @Column({ nullable: true })
  userId: number; // Uploader user ID

  @Column({ nullable: true })
  relatedId: number; // Related entity ID (e.g., news ID)

  @Column({ nullable: true, length: 50 })
  relatedType: string; // Related entity type (e.g., news, avatar)

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
