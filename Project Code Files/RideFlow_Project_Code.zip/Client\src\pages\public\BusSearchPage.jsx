import { BusBookingWorkflow } from '../../components/bus/BusBookingWorkflow';

export function BusSearchPage() {
  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <h1>Bus Tickets</h1>
          <p className="muted-text">
            Search verified routes, pick seats, and hold tickets for 5 minutes.
          </p>
        </section>
        <BusBookingWorkflow />
      </div>
    </main>
  );
}
