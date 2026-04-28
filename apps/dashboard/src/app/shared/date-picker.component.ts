import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  signal,
  computed,
  HostListener,
  ElementRef,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const DAYS = ['Su','Mo','Tu','We','Th','Fr','Sa'];

@Component({
  selector: 'app-date-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="relative">
      <!-- Trigger button -->
      <button type="button" (click)="toggle()"
        class="tv-input text-left flex items-center justify-between gap-2 cursor-pointer">
        <span [class]="value ? 'text-tv-text' : 'text-tv-faint'">
          {{ displayValue() || 'Select date' }}
        </span>
        <svg class="w-3.5 h-3.5 text-tv-muted flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
        </svg>
      </button>

      <!-- Calendar dropdown -->
      @if (open()) {
        <div class="absolute z-50 mt-1 bg-tv-dark border border-tv-border rounded-sm shadow-2xl shadow-black/60 w-72 animate-fade-in"
          (click)="$event.stopPropagation()">
          <!-- Month / Year nav -->
          <div class="flex items-center justify-between px-4 py-3 border-b border-tv-border">
            <button type="button" (click)="prevMonth()"
              class="p-1 text-tv-muted hover:text-tv-gold transition-colors rounded-sm">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
              </svg>
            </button>
            <span class="text-tv-text text-xs font-bold uppercase tracking-military">
              {{ monthName() }} {{ year() }}
            </span>
            <button type="button" (click)="nextMonth()"
              class="p-1 text-tv-muted hover:text-tv-gold transition-colors rounded-sm">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </button>
          </div>

          <!-- Day headers -->
          <div class="grid grid-cols-7 px-3 pt-2">
            @for (d of days; track d) {
              <div class="text-center text-tv-faint text-xs py-1 font-semibold uppercase tracking-wider">{{ d }}</div>
            }
          </div>

          <!-- Day grid -->
          <div class="grid grid-cols-7 px-3 pb-3 gap-0.5">
            @for (cell of calendarCells(); track $index) {
              @if (cell === null) {
                <div></div>
              } @else {
                <button type="button"
                  (click)="selectDay(cell)"
                  [class]="getDayClass(cell)"
                  class="h-8 w-full flex items-center justify-center text-xs rounded-sm transition-colors">
                  {{ cell }}
                </button>
              }
            }
          </div>

          <!-- Quick actions -->
          <div class="border-t border-tv-border px-3 py-2 flex gap-2">
            <button type="button" (click)="selectToday()"
              class="flex-1 text-xs text-tv-gold hover:text-tv-gold-light uppercase tracking-military py-1 transition-colors">
              Today
            </button>
            @if (value) {
              <button type="button" (click)="clear()"
                class="flex-1 text-xs text-tv-muted hover:text-red-400 uppercase tracking-military py-1 transition-colors">
                Clear
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class DatePickerComponent implements OnInit {
  @Input() value = '';
  @Output() valueChange = new EventEmitter<string>();

  private el = inject(ElementRef);

  open = signal(false);
  month = signal(new Date().getMonth());
  year = signal(new Date().getFullYear());

  days = DAYS;
  monthName = computed(() => MONTHS[this.month()]);

  displayValue = computed(() => {
    if (!this.value) return '';
    const d = new Date(this.value + 'T00:00:00');
    return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
  });

  calendarCells = computed((): (number | null)[] => {
    const firstDay = new Date(this.year(), this.month(), 1).getDay();
    const daysInMonth = new Date(this.year(), this.month() + 1, 0).getDate();
    const cells: (number | null)[] = Array(firstDay).fill(null);
    for (let i = 1; i <= daysInMonth; i++) cells.push(i);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  });

  ngOnInit(): void {
    if (this.value) {
      const d = new Date(this.value + 'T00:00:00');
      this.month.set(d.getMonth());
      this.year.set(d.getFullYear());
    }
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (!this.el.nativeElement.contains(e.target)) {
      this.open.set(false);
    }
  }

  toggle(): void { this.open.update((v) => !v); }

  prevMonth(): void {
    if (this.month() === 0) { this.month.set(11); this.year.update((y) => y - 1); }
    else this.month.update((m) => m - 1);
  }
  nextMonth(): void {
    if (this.month() === 11) { this.month.set(0); this.year.update((y) => y + 1); }
    else this.month.update((m) => m + 1);
  }

  selectDay(day: number): void {
    const iso = `${this.year()}-${String(this.month() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    this.valueChange.emit(iso);
    this.open.set(false);
  }

  selectToday(): void {
    const d = new Date();
    this.month.set(d.getMonth());
    this.year.set(d.getFullYear());
    this.selectDay(d.getDate());
  }

  clear(): void { this.valueChange.emit(''); this.open.set(false); }

  getDayClass(day: number): string {
    const iso = `${this.year()}-${String(this.month() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isSelected = iso === this.value;
    const todayIso = new Date().toISOString().split('T')[0];
    const isToday = iso === todayIso;

    if (isSelected) return 'bg-tv-gold text-tv-black font-bold';
    if (isToday)    return 'border border-tv-gold text-tv-gold font-semibold';
    return 'text-tv-muted hover:bg-tv-elevated hover:text-tv-text';
  }
}
