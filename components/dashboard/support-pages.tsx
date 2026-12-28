import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDashboardDate } from "@/lib/dashboard/view-models";
import type { HelpMessage, HelpTicket, IdeaWithVote } from "@/lib/support/loaders";
import {
  audienceLabel,
  helpAuthorLabel,
  ideaStatusLabel,
  ideaStatusTone,
  powerSourceLabel,
  ticketKindLabel,
  ticketStatusLabel,
  ticketStatusTone,
  type SupportRole,
  type UserTicketKind,
} from "@/lib/support/validation";
import {
  DeleteIdeaForm,
  HelpTicketForm,
  IdeaForm,
  IdeaVoteForm,
  TicketReplyForm,
  TicketStatusForms,
  type HelpTicketContext,
} from "./support-forms";

export function SupportSetupCard() {
  return (
    <Card title="Help and Ideas need one setup step">
      <p className="text-muted">
        Help and Ideas are not set up in this database yet. The owner needs to run migration
        0009 in the test Supabase project, then refresh this page. The rest of your dashboard
        still works.
      </p>
    </Card>
  );
}

export function SupportFailedCard({ what }: { what: string }) {
  return (
    <Card title={`We could not load ${what}`}>
      <p className="text-muted">
        Something went wrong while loading. Please refresh the page. If it keeps happening,
        try again in a few minutes.
      </p>
    </Card>
  );
}

function ChoiceLink({
  href,
  title,
  description,
  current,
}: {
  href: string;
  title: string;
  description: string;
  current?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={
        "rw-lift flex min-h-11 flex-col gap-1 rounded-card border bg-surface p-4 text-foreground " +
        (current ? "border-accent ring-1 ring-accent" : "")
      }
    >
      <span className="font-heading text-base font-semibold">{title}</span>
      <span className="text-muted">{description}</span>
    </Link>
  );
}

export function HelpPageContent({
  role,
  tickets,
  setupNeeded,
  failed,
  initialKind = "help",
  context = {},
  timeZone,
}: {
  role: SupportRole;
  tickets: HelpTicket[];
  setupNeeded: boolean;
  failed: boolean;
  initialKind?: UserTicketKind;
  context?: HelpTicketContext;
  timeZone: string;
}) {
  if (setupNeeded) return <SupportSetupCard />;
  const contextQuery = context.pagePath
    ? `&pagePath=${encodeURIComponent(context.pagePath)}`
    : "";
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ChoiceLink
          href={`/${role}/help?kind=help${contextQuery}#ask`}
          title="I need help"
          description="Something is not working, or you are stuck."
          current={initialKind === "help"}
        />
        <ChoiceLink
          href={`/${role}/help?kind=money${contextQuery}#ask`}
          title="Money problem"
          description="A payment, plan or charge looks wrong."
          current={initialKind === "money"}
        />
        <ChoiceLink
          href={`/${role}/ideas`}
          title="I have an idea"
          description="Suggest an improvement and let others vote."
        />
      </div>

      <Card title="Message the owner" className="scroll-mt-6">
        <div id="ask" className="scroll-mt-6">
          <p className="mb-5 text-muted">
            This goes straight to the ReelWright owner. You will see the reply here, in this
            ticket.
          </p>
          <HelpTicketForm
            key={initialKind}
            role={role}
            initialKind={initialKind}
            context={context}
          />
        </div>
      </Card>

      {failed ? (
        <SupportFailedCard what="your tickets" />
      ) : tickets.length === 0 ? (
        <EmptyState
          title="No tickets yet"
          description="When you message the owner, your tickets and replies will live here."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <h3 className="font-heading text-lg font-semibold">Your tickets</h3>
          {tickets.map((ticket) => (
            <Card key={ticket.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-heading text-lg font-semibold">{ticket.subject}</p>
                  <p className="mt-1 text-muted">
                    {ticketKindLabel(ticket.kind)} · Updated{" "}
                    {formatDashboardDate(ticket.updated_at, timeZone)}
                  </p>
                </div>
                <Badge variant={ticketStatusTone(ticket.status)}>
                  {ticketStatusLabel(ticket.status)}
                </Badge>
              </div>
              <div className="mt-4">
                <Link
                  href={`/${role}/help/${ticket.id}`}
                  className={buttonStyles({ variant: "secondary", size: "sm" })}
                >
                  Open ticket
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export function TicketThreadContent({
  role,
  ticket,
  messages,
  setupNeeded,
  failed,
  timeZone,
}: {
  role: SupportRole;
  ticket: HelpTicket;
  messages: HelpMessage[];
  setupNeeded: boolean;
  failed: boolean;
  timeZone: string;
}) {
  if (setupNeeded) return <SupportSetupCard />;
  const power = powerSourceLabel(ticket.power_source);
  return (
    <>
      <div>
        <Link href={`/${role}/help`} className={buttonStyles({ variant: "ghost", size: "sm" })}>
          ← Back to Help
        </Link>
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-heading text-lg font-semibold">{ticket.subject}</p>
            <p className="mt-1 text-muted">
              {ticketKindLabel(ticket.kind)} · Opened{" "}
              {formatDashboardDate(ticket.created_at, timeZone)}
            </p>
            {ticket.page_path ? (
              <p className="mt-1 text-muted">Page: {ticket.page_path}</p>
            ) : null}
            {power ? (
              <p className="mt-1 text-muted">
                Power: {power}
                {ticket.power_ready === null
                  ? ""
                  : ticket.power_ready
                    ? " (ready)"
                    : " (not ready)"}
              </p>
            ) : null}
          </div>
          <Badge variant={ticketStatusTone(ticket.status)}>
            {ticketStatusLabel(ticket.status)}
          </Badge>
        </div>
        <div className="mt-4">
          <TicketStatusForms role={role} ticketId={ticket.id} status={ticket.status} />
        </div>
      </Card>

      {failed ? (
        <SupportFailedCard what="the messages" />
      ) : (
        <div className="flex flex-col gap-4">
          {messages.map((message) => (
            <Card key={message.id}>
              <p className="font-heading text-base font-semibold">
                {helpAuthorLabel(message.author_kind)}
                <span className="ml-2 text-sm font-normal text-muted">
                  {formatDashboardDate(message.created_at, timeZone)}
                </span>
              </p>
              <p className="mt-2 whitespace-pre-wrap text-foreground">{message.body}</p>
            </Card>
          ))}
          {messages.length === 0 ? (
            <EmptyState
              title="No messages yet"
              description="Replies from you and the owner will appear here."
            />
          ) : null}
        </div>
      )}

      <Card title={ticket.status === "closed" ? "Reply and reopen" : "Reply"}>
        <TicketReplyForm role={role} ticketId={ticket.id} />
      </Card>
    </>
  );
}

export function IdeasPageContent({
  role,
  ideas,
  viewerId,
  setupNeeded,
  failed,
  timeZone,
}: {
  role: SupportRole;
  ideas: IdeaWithVote[];
  viewerId: string;
  setupNeeded: boolean;
  failed: boolean;
  timeZone: string;
}) {
  if (setupNeeded) return <SupportSetupCard />;
  return (
    <>
      <Card title="Share an idea">
        <p className="mb-5 text-muted">
          Tell the owner what would make ReelWright better for you. Other signed-in users can
          vote, so the most wanted ideas rise to the top.
        </p>
        <IdeaForm role={role} />
      </Card>

      {failed && ideas.length === 0 ? (
        <SupportFailedCard what="ideas" />
      ) : ideas.length === 0 ? (
        <EmptyState
          title="No ideas yet"
          description="Be the first: share one small improvement that would help you every week."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <h3 className="font-heading text-lg font-semibold">Ideas from everyone</h3>
          {ideas.map((idea) => {
            const mine = idea.user_id === viewerId;
            return (
              <Card key={idea.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-heading text-lg font-semibold">{idea.title}</p>
                    <p className="mt-1 text-muted">
                      {audienceLabel(idea.audience)}
                      {mine ? " · Your idea" : ""} ·{" "}
                      {formatDashboardDate(idea.created_at, timeZone)}
                    </p>
                  </div>
                  <Badge variant={ideaStatusTone(idea.status)}>
                    {ideaStatusLabel(idea.status)}
                  </Badge>
                </div>
                {idea.body ? (
                  <p className="mt-3 whitespace-pre-wrap text-muted">{idea.body}</p>
                ) : null}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <IdeaVoteForm
                    role={role}
                    ideaId={idea.id}
                    myVote={idea.myVote}
                    voteCount={idea.vote_count}
                  />
                  {mine && idea.status === "open" ? (
                    <DeleteIdeaForm role={role} ideaId={idea.id} title={idea.title} />
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
