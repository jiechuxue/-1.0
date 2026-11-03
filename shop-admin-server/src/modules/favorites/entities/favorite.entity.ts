import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';

@Entity('favorites')
@Unique(['userId', 'productId'])
export class Favorite {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: false })
  userId: number;

  @Column({ nullable: false })
  productId: number;

  @Column({ nullable: false })
  merchantId: number;

  @Column({ length: 200 })
  productName: string;

  @Column({ length: 50 })
  productNo: string;

  /** 所选品种名（无品种商品为空串），收藏列表展示时可作规格摘要 */
  @Column({ length: 100, default: '' })
  specName: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  price: number;

  @Column({ nullable: true, length: 500 })
  image: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}