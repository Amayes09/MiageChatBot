import {
  Component, OnDestroy, ViewChild, ElementRef,
  AfterViewChecked, ChangeDetectorRef, ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ChatService, Message } from '../../services/chat.service';

const SUGGESTIONS = [
  'Quel est le programme du lundi en Session 1 ?',
  "Qu'est-ce que le groupe IBI a mardi matin ?",
  'Quand commencent les partiels ?',
  'Quelles matières y a-t-il en Semestre 1 ?',
  'Qui enseigne INF1 ?',
  'Quelles sont les dates de la Session 2 ?',
];

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ChatComponent implements OnDestroy, AfterViewChecked {
  @ViewChild('feed') feed!: ElementRef<HTMLDivElement>;

  messages: Message[] = [{
    role: 'assistant',
    content: 'Bonjour ! Je suis **MAIA**, votre assistante MIAGE Sorbonne.\nPosez-moi vos questions sur l\'emploi du temps, les matières ou les sessions — je consulte les données réelles de votre promo.',
    timestamp: new Date()
  }];

  input = '';
  loading = false;
  showSuggestions = true;
  suggestions = SUGGESTIONS;

  private sub?: Subscription;
  private doScroll = false;

  constructor(private svc: ChatService, private cdr: ChangeDetectorRef) {}

  ngOnDestroy() { this.sub?.unsubscribe(); }

  ngAfterViewChecked() {
    if (this.doScroll) {
      this.feed?.nativeElement.scrollTo({ top: this.feed.nativeElement.scrollHeight, behavior: 'smooth' });
      this.doScroll = false;
    }
  }

  get canSend() { return this.input.trim().length > 0 && !this.loading; }

  onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); }
  }

  pick(q: string) { this.input = q; this.send(); }

  send() {
    const text = this.input.trim();
    if (!text || this.loading) return;

    this.showSuggestions = false;
    this.input = '';
    this.loading = true;

    this.messages.push({ role: 'user', content: text, timestamp: new Date() });

    const idx = this.messages.length;
    this.messages.push({ role: 'assistant', content: '', timestamp: new Date(), loading: true });
    this.doScroll = true;
    this.cdr.markForCheck();

    const history = this.messages.slice(0, idx - 1)
      .filter(m => !m.loading)
      .map(m => ({ role: m.role, content: m.content }));

    this.sub = this.svc.send(text, history).subscribe({
      next: r => {
        this.messages[idx] = { role: 'assistant', content: r.answer, timestamp: new Date() };
        this.loading = false;
        this.doScroll = true;
        this.cdr.markForCheck();
      },
      error: (e: Error) => {
        this.messages[idx] = { role: 'assistant', content: `⚠️ ${e.message}`, timestamp: new Date(), error: true };
        this.loading = false;
        this.doScroll = true;
        this.cdr.markForCheck();
      }
    });
  }

  reset() {
    this.messages = [{
      role: 'assistant',
      content: 'Conversation réinitialisée. Comment puis-je vous aider ?',
      timestamp: new Date()
    }];
    this.showSuggestions = true;
    this.cdr.markForCheck();
  }

  fmt(text: string): string {
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  trackIdx(i: number) { return i; }
}
