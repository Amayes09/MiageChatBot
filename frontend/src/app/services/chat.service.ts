import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  loading?: boolean;
  error?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private api = 'http://localhost:3000/api';

  constructor(private http: HttpClient) {}

  send(message: string, history: { role: string; content: string }[]): Observable<{ answer: string; sources: string[] }> {
    return this.http.post<{ answer: string; sources: string[] }>(
      `${this.api}/chat`,
      { message, history }
    ).pipe(catchError((e: HttpErrorResponse) => {
      const msg = e.status === 0
        ? 'Impossible de joindre le serveur. Vérifiez que le backend tourne sur le port 3000.'
        : (e.error?.error || `Erreur ${e.status}`);
      return throwError(() => new Error(msg));
    }));
  }
}
