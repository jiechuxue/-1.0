import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('carts')
export class Cart {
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

  /** 所选品种名（无品种商品为空串），用于区分同商品的不同品种 */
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

  @Column({ default: 1 })
  quantity: number;

  @Column({ nullable: true, length: 500 })
  image: string;

  @Column({ default: 0 })
  stock: number;

  @Column({ default: false })
  checked: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
