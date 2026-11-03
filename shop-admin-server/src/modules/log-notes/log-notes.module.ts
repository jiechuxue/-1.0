import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LogNoteEntity } from './entities/log-note.entity';
import { LogNotesController } from './log-notes.controller';
import { LogNotesService } from './log-notes.service';

@Module({
  imports: [TypeOrmModule.forFeature([LogNoteEntity])],
  controllers: [LogNotesController],
  providers: [LogNotesService],
})
export class LogNotesModule {}
