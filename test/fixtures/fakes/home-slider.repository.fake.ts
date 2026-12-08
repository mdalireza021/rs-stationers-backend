import { isScheduled } from '../../../src/modules/home/home-slider-link.js';
import type {
  HomeSliderInput,
  HomeSliderRepository,
} from '../../../src/modules/home/home-slider.repository.js';
import type { HomeSlider } from '../../../src/modules/home/schemas/home-slider.schema.js';

type PublicApi<T> = Pick<T, keyof T>;

const inOrder = (a: HomeSlider, b: HomeSlider) =>
  a.displayOrder - b.displayOrder || a.sliderId - b.sliderId;

/** The `home_sliders` collection in memory. */
export class InMemoryHomeSliderRepository implements PublicApi<HomeSliderRepository> {
  private sliders: HomeSlider[] = [];
  private lastId = 0;

  clear(): void {
    this.sliders = [];
    this.lastId = 0;
  }

  findAll(): Promise<HomeSlider[]> {
    return Promise.resolve(structuredClone([...this.sliders].sort(inOrder)));
  }

  findById(sliderId: number): Promise<HomeSlider | null> {
    const slider = this.sliders.find((s) => s.sliderId === sliderId);
    return Promise.resolve(slider ? structuredClone(slider) : null);
  }

  findShowing(now: Date, limit: number): Promise<HomeSlider[]> {
    return Promise.resolve(
      structuredClone(
        this.sliders
          .filter((s) => s.published && isScheduled(s, now))
          .sort(inOrder)
          .slice(0, limit),
      ),
    );
  }

  create(input: HomeSliderInput): Promise<HomeSlider> {
    const now = new Date();
    const slider: HomeSlider = {
      ...structuredClone(input),
      sliderId: ++this.lastId,
      createdAt: now,
      updatedAt: now,
    };
    this.sliders.push(slider);
    return Promise.resolve(structuredClone(slider));
  }

  replace(
    sliderId: number,
    input: HomeSliderInput,
  ): Promise<HomeSlider | null> {
    const slider = this.sliders.find((s) => s.sliderId === sliderId);
    if (!slider) return Promise.resolve(null);
    Object.assign(slider, structuredClone(input), { updatedAt: new Date() });
    return Promise.resolve(structuredClone(slider));
  }

  delete(sliderId: number): Promise<boolean> {
    const before = this.sliders.length;
    this.sliders = this.sliders.filter((s) => s.sliderId !== sliderId);
    return Promise.resolve(this.sliders.length < before);
  }
}
