import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { HomeSettingsDto } from '../dto/home-settings.dto';

@Entity('home_settings')
export class HomeSettingsEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key: string;

  @Column({ type: 'json' })
  settings: HomeSettingsDto;

  @UpdateDateColumn()
  updatedAt: Date;
}