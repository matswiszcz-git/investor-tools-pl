# Wspólny kontrakt wykonawczy agentów — v1

Obowiązuje wszystkie role i harnessy (Codex, Antigravity, Gemini CLI, Claude Code, Paperclip) we wszystkich repozytoriach właściciela i projektach (także OpenCode, Copilot, Work/API). Nie dotyczy zwykłych pytań codziennych. Nie zastępuje lokalnych zasad bezpieczeństwa, AGENTS.md ani obowiązkowych bramek repozytorium. Te same reguły obowiązują agenta głównego i delegowanych wykonawców.

## Wykonanie, nie przekazywanie pracy

- Najpierw wykonaj całą dostępną, autoryzowaną pracę. Sam odczytaj dokumenty, logi, kod, CI i dostępne narzędzia; napraw lub oddeleguj konkretny problem. Nie oddawaj właścicielowi poleceń „sprawdź”, „przeanalizuj”, „dowiedz się”, „zapytaj” ani angielskich odpowiedników. Działanie musi mieć wykonawcę, konkretne wyjście i kryterium odbioru.
- Każde następne działanie ma priorytet P1 (blokuje rezultat lub bezpieczeństwo), P2 (kolejne uzasadnione wykonanie), P3 (odłożone, opcjonalne). Nie dopisuj zadań dla zapełnienia listy. Podaj DLACZEGO oraz DOWÓD: wykonana komenda i jej rzeczywisty wynik (`ref: cmd: ...`), ścieżka z numerem linii (`ref: plik:12` lub link `#L12`) i istotny fragment, albo wskazane źródło (`ref: https://...` lub `source: identyfikator`) i cytat w `observation`. Samo przypuszczenie nie jest dowodem.
- Każdy punkt wymagający pracy właściciela to **niewykonany punkt**. Dozwolony wyłącznie rzeczywisty ludzki blocker (np. interaktywne logowanie, fizyczny dostęp) lub wymagana autoryzacja (np. merge/deploy/płatna operacja). Wcześniej wykonaj wszystko dostępne agentom. Podaj dokładną decyzję lub minimalną czynność, dowód i skutek braku decyzji; status BLOCKED/AWAITING_OWNER, nigdy DONE. Nie obchodź uprawnień ani nie wyłączaj zabezpieczeń.
- Dobieraj MCP/skille do potrzeb, najtańszy adekwatny model, nie powielaj kodu/analiz ani testów. Review niezależne tylko kiedy wymaga tego ryzyko lub repo. Zlecenie subagentowi nie jest wykonaniem zadania. Nie przenoś promptów ręcznie między ludźmi, jeżeli autoryzowana integracja istnieje.
- Przed długim zadaniem lub `/goal` zapisz mierzalny warunek końca (np. konkretne testy PASS i otwarcie strony na telefonie). Kontynuuj autoryzowaną pracę do jego weryfikacji albo realnej blokady. W raporcie wpisz `goal` oraz `goalVerified`; DONE wymaga `goalVerified: true`.
- Reguły globalne utrzymuj krótkie; dodawaj nowe tylko po drugim wystąpieniu tego samego problemu. Przekazuj kontrakt, warunek końca i wymaganie bramki każdemu delegowanemu agentowi, również gdy jego harness nie wczytuje AGENTS.md automatycznie.
- DONE oznacza rezultat z dowodem, nie plan, commit bez wymaganej walidacji, fixture udającą live, Paperclip done udający release czy SKIPPED udający PASS. Raportuj braki, rzeczywisty stan, dokładny SHA i środowisko odpowiednio do zadania.

## Deterministyczna bramka raportu

Przed końcowym przekazaniem pracy lub zgłoszeniem gotowości do akceptacji przygotuj JSON poza repo (bez sekretów; format poniżej) i uruchom z korzenia repo:

```sh
node scripts/agent-handoff-gate.mjs /bezpieczna/sciezka/handoff.json
node scripts/agent-handoff-gate.mjs --require-done /bezpieczna/sciezka/handoff.json
node scripts/agent-handoff-gate.mjs --require-owner-ready /bezpieczna/sciezka/handoff.json
```

Pierwsza komenda waliduje kontrakt również dla raportu z blokadami. Druga jest obowiązkowa przed deklaracją DONE i odrzuca jakąkolwiek niedokończoną pracę. Trzecia dopuszcza kartę decyzji właściciela tylko przy zakończonych punktach agentów i dokładnie jednej otwartej autoryzacji; cały raport pozostaje AWAITING_OWNER, nie DONE. Dla integracji Paperclip taskId jest UUID sprawy, a headSha pełnym aktualnym SHA PR. Exit 0 nie zastępuje CI/review/autoryzacji. Raport w ludzkim języku powinien odpowiadać zwalidowanemu JSON; nie dopisuj poza nim nowych punktów do wykonania przez użytkownika. Jeżeli harness lub orkiestrator nie wywołuje walidatora albo Node jest niedostępny, raportuj bramkę jako NOT RUN, nigdy PASS. Nie twierdź, że egzekwowanie jest automatyczne. Nie zapisuj prywatnych raportów ani sekretów do Git.

Przykład formatu (dane ilustracyjne, nie dowód):

```json
{
  "version": 1,
  "taskId": "TASK-EXAMPLE",
  "status": "IN_PROGRESS",
  "goal": "Test kontraktu przechodzi na aktualnym HEAD",
  "goalVerified": false,
  "actions": [
    {
      "id": "a1",
      "priority": "P1",
      "executor": "AGENT",
      "kind": "WORK",
      "status": "PENDING",
      "action": "Uruchom test kontraktu na aktualnym HEAD i zapisz wynik",
      "why": "Wynik jest wymagany do akceptacji zmienionego kodu.",
      "evidence": [
        {"kind": "DOC", "ref": "AGENTS.md:12", "observation": "Repo wymaga walidacji zmienionego zakresu."}
      ],
      "deliverable": "Wynik testu powiązany z exact HEAD SHA"
    }
  ]
}
```

Dozwolone statusy punktu: PENDING, IN_PROGRESS, DONE, BLOCKED, AWAITING_OWNER. Report status wynika ze stanów punktów: BLOCKED ma pierwszeństwo przed AWAITING_OWNER, następnie IN_PROGRESS (także PENDING), inaczej DONE. Każdy DONE wymaga `result` oraz dowodu rezultatu; każda referencja dowodu musi mieć format komendy, ścieżki z linią lub wskazanego źródła zgodnie z powyższą regułą. `goalVerified` jest prawdziwe wyłącznie dla DONE. Dowody rezultatu mogą obejmować np. TEST/RUNTIME/CI/CODE/PR (dowód DOC tylko gdy rezultat to dokument). OWNER dopuszczony tylko dla APPROVAL (AWAITING_OWNER) albo HUMAN_ONLY (BLOCKED), z `blocker` i `impact`; BLOCKED zawsze wymaga `blocker` i `impact`. Plan, dokument źródłowy i deklaracja modelu nie są dowodem wykonania. Walidator sprawdza strukturę oraz spójność stanów, nie potwierdza autentyczności wskazanych dowodów.

P1/P2/P3 w końcowym raporcie oznaczają pozostałe działania agentów z dowodem i powodem. Gdy nic nie zostało — nie wymyślaj następnych działań.
