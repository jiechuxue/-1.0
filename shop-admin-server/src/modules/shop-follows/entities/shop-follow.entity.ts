import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

/**
 * 买家关注店铺。
 *
 * 唯一索引 (userId, merchantId) 保证「同一个人不能关注同一家店两次」——
 * 没有它的话并发点两次关注会插出两条，列表页就会出现重复行。
 * ⚠ TypeORM 的 @Unique 决定建表约束；先删掉唯一索引，@Unique 不会再被应用（synchronize 不会改已有索引）。
 */
@Index('idx_follow_user', ['userId'])
@Index('idx_follow_merchant', ['merchantId'])
@Entity('shop_follows')
export class ShopFollow {
  @ApiProperty({ description: '关注记录ID', example: 1 })
  // ⚠ 必须 @PrimaryGeneratedColumn，用 @Column() 会抛 MissingPrimaryColumnError（后端直接起不来）
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '关注人（买家）用户ID', example: 65 })
  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ApiProperty({ description: '被关注的商家账号ID', example: 32 })
  @Column()
  merchantId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'merchantId' })
  merchant: User;

  @ApiProperty({ description: '关注时间' })
  @CreateDateColumn()
  createdAt: Date;
}