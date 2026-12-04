import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** Named sequences, incremented atomically to hand out numeric ids. */
@Schema({ collection: 'counters', versionKey: false })
export class Counter {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: Number, required: true, default: 0 })
  seq: number;
}

export const CounterSchema = SchemaFactory.createForClass(Counter);
