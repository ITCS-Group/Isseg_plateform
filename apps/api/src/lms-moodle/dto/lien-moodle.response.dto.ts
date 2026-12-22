import { ApiProperty } from '@nestjs/swagger';

export class LienMoodleResponseDto {
  @ApiProperty({
    example: 'https://moodle.isseg.edu.gn/course/view.php?name=SEDU-L3-S1-101%2FSEDU-L3-A',
    description: 'Adresse du cours Moodle du cours-classe (nom abrégé encodé)',
  })
  url: string;
}
