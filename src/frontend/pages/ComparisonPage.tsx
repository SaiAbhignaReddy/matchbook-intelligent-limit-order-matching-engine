import { useState } from 'react';

interface ComparisonOrder {
  orderId: string;
  side: 'BUY' | 'SELL';
  price: number;
  quantity: number;
}

interface SingleOrderExecution {
  order: ComparisonOrder;
  result: any;
  trades: any[];
  filledQty: number;
  remainingQty: number;
}

interface SingleOrderResult {
  orders: {
    buy: ComparisonOrder;
    sell: ComparisonOrder;
  };
  naive: {
    results: SingleOrderExecution[];
    trades: any[];
    filledQty: number;
    remainingQty: number;
    operationsPerformed: number;
    ordersScanned: number;
    rotations: number;
    executionTimeMs: number;
    finalBookState: any;
  };
  optimized: {
    results: SingleOrderExecution[];
    trades: any[];
    filledQty: number;
    remainingQty: number;
    operationsPerformed: number;
    ordersScanned: number;
    rotations: number;
    executionTimeMs: number;
    steps: any[];
    finalBookState: any;
  };
  tradesIdentical: boolean;
  bookStateIdentical: boolean;
  resultsIdentical: boolean;
}

export default function ComparisonPage() {
  const [activeTab, setActiveTab] = useState<'single' | 'bulk'>('single');

  // BUY order states
  const [buyOrderId, setBuyOrderId] = useState('MY-BUY-1');
  const [buyPrice, setBuyPrice] = useState('1005');
  const [buyQuantity, setBuyQuantity] = useState('50');

  // SELL order states
  const [sellOrderId, setSellOrderId] = useState('MY-SELL-1');
  const [sellPrice, setSellPrice] = useState('1005');
  const [sellQuantity, setSellQuantity] = useState('50');

  const [singleResult, setSingleResult] =
    useState<SingleOrderResult | null>(null);

  // Bulk comparison states
  const [eventCount, setEventCount] = useState(2000);
  const [seed, setSeed] = useState(42);
  const [bulkResult, setBulkResult] = useState<any>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Single comparison: submit BUY and SELL together
  const handleSingleCompare = async () => {
    setError('');
    setSingleResult(null);

    if (
      !buyOrderId.trim() ||
      !sellOrderId.trim() ||
      !buyPrice ||
      !sellPrice ||
      !buyQuantity ||
      !sellQuantity
    ) {
      setError('Please fill in all BUY and SELL order details.');
      return;
    }

    if (buyOrderId.trim() === sellOrderId.trim()) {
      setError('BUY and SELL order IDs must be different.');
      return;
    }

    const values = [
      Number(buyPrice),
      Number(buyQuantity),
      Number(sellPrice),
      Number(sellQuantity),
    ];

    if (
      values.some(
        value => !Number.isInteger(value) || value <= 0
      )
    ) {
      setError('Price and quantity must be positive whole numbers.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/compare-single', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          buyOrder: {
            orderId: buyOrderId.trim(),
            price: Number(buyPrice),
            quantity: Number(buyQuantity),
          },
          sellOrder: {
            orderId: sellOrderId.trim(),
            price: Number(sellPrice),
            quantity: Number(sellQuantity),
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || 'BUY and SELL comparison failed.'
        );
      }

      setSingleResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Existing bulk comparison
  const handleBulkCompare = async () => {
    setError('');
    setBulkResult(null);
    setLoading(true);

    try {
      const response = await fetch('/api/compare', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          eventCount,
          seed,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Bulk comparison failed.');
      }

      setBulkResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      );
    } finally {
      setLoading(false);
    }
  };

  const panelStyle = {
    background: '#171923',
    border: '1px solid #343849',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '18px',
  };

  const inputStyle = {
    width: '100%',
    padding: '11px',
    background: '#202433',
    color: '#ffffff',
    border: '1px solid #41475a',
    borderRadius: '7px',
    marginTop: '7px',
    boxSizing: 'border-box' as const,
  };

  const buttonStyle = {
    padding: '11px 20px',
    background: '#6658e8',
    color: 'white',
    border: 'none',
    borderRadius: '7px',
    cursor: 'pointer',
    fontWeight: 600 as const,
  };

  const metricStyle = {
    background: '#202433',
    padding: '14px',
    borderRadius: '8px',
    minWidth: '120px',
  };

  const renderMetrics = (title: string, result: any) => (
    <div style={panelStyle}>
      <h3>{title}</h3>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: '12px',
        }}
      >
        <div style={metricStyle}>
          <small>Filled quantity</small>
          <h2>{result.filledQty}</h2>
        </div>

        <div style={metricStyle}>
          <small>Remaining quantity</small>
          <h2>{result.remainingQty}</h2>
        </div>

        <div style={metricStyle}>
          <small>Operations</small>
          <h2>{result.operationsPerformed}</h2>
        </div>

        <div style={metricStyle}>
          <small>Orders scanned</small>
          <h2>{result.ordersScanned}</h2>
        </div>

        <div style={metricStyle}>
          <small>Rotations</small>
          <h2>{result.rotations}</h2>
        </div>

        <div style={metricStyle}>
          <small>Execution time</small>
          <h2>{result.executionTimeMs} ms</h2>
        </div>
      </div>
    </div>
  );

  const renderOrderResults = (
    title: string,
    results: SingleOrderExecution[]
  ) => (
    <div style={panelStyle}>
      <h3>{title}</h3>

      {results?.length ? (
        results.map((item, index) => (
          <div
            key={`${item.order.orderId}-${index}`}
            style={{
              background: '#202433',
              borderRadius: '8px',
              padding: '15px',
              marginBottom: '12px',
            }}
          >
            <h4>
              {item.order.side} Order: {item.order.orderId}
            </h4>

            <p>Price: {item.order.price}</p>
            <p>Original quantity: {item.order.quantity}</p>
            <p>Filled quantity: {item.filledQty}</p>
            <p>Remaining quantity: {item.remainingQty}</p>
          </div>
        ))
      ) : (
        <p>No order execution details returned.</p>
      )}
    </div>
  );

  const renderTrades = (trades: any[]) => (
    <div style={{ overflowX: 'auto' }}>
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          textAlign: 'left',
        }}
      >
        <thead>
          <tr>
            {['Buy Order', 'Sell Order', 'Price', 'Quantity'].map(
              header => (
                <th
                  key={header}
                  style={{
                    padding: '12px',
                    borderBottom: '1px solid #41475a',
                  }}
                >
                  {header}
                </th>
              )
            )}
          </tr>
        </thead>

        <tbody>
          {!trades?.length ? (
            <tr>
              <td colSpan={4} style={{ padding: '12px' }}>
                No trades executed.
              </td>
            </tr>
          ) : (
            trades.map((trade: any, index: number) => (
              <tr key={index}>
                <td style={{ padding: '12px' }}>
                  {trade.buyOrderId}
                </td>
                <td style={{ padding: '12px' }}>
                  {trade.sellOrderId}
                </td>
                <td style={{ padding: '12px' }}>
                  {trade.price}
                </td>
                <td style={{ padding: '12px' }}>
                  {trade.quantity}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div
      style={{
        padding: '25px',
        background: '#10121b',
        color: '#ffffff',
        minHeight: '100vh',
      }}
    >
      <h1>Algorithm Comparison</h1>

      <p style={{ color: '#a6adbd' }}>
        Compare the Naive Array-Based algorithm with the Optimized
        AVL Tree, FIFO Queue and Hash Map implementation.
      </p>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '12px', margin: '25px 0' }}>
        <button
          style={{
            ...buttonStyle,
            background: activeTab === 'single' ? '#6658e8' : '#343849',
          }}
          onClick={() => {
            setActiveTab('single');
            setError('');
          }}
        >
          Single Order Comparison
        </button>

        <button
          style={{
            ...buttonStyle,
            background: activeTab === 'bulk' ? '#6658e8' : '#343849',
          }}
          onClick={() => {
            setActiveTab('bulk');
            setError('');
          }}
        >
          Bulk Comparison
        </button>
      </div>

      {error && (
        <div
          style={{
            ...panelStyle,
            color: '#ff7777',
            borderColor: '#a94444',
          }}
        >
          {error}
        </div>
      )}

      {/* Single BUY and SELL Comparison */}
      {activeTab === 'single' && (
        <>
          <div style={panelStyle}>
            <h2>Compare BUY and SELL Orders</h2>

            <p style={{ color: '#a6adbd' }}>
              Enter one BUY order and one SELL order. Both algorithms
              will process the same two orders independently.
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '18px',
              }}
            >
              {/* BUY Order */}
              <div
                style={{
                  background: '#202433',
                  padding: '18px',
                  borderRadius: '10px',
                  border: '1px solid #299b68',
                }}
              >
                <h3 style={{ color: '#55d69a' }}>BUY ORDER</h3>

                <label>
                  BUY Order ID
                  <input
                    style={inputStyle}
                    value={buyOrderId}
                    onChange={e => setBuyOrderId(e.target.value)}
                    placeholder="Enter BUY order ID"
                  />
                </label>

                <label>
                  BUY Price
                  <input
                    style={inputStyle}
                    type="number"
                    min="1"
                    step="1"
                    value={buyPrice}
                    onChange={e => setBuyPrice(e.target.value)}
                  />
                </label>

                <label>
                  BUY Quantity
                  <input
                    style={inputStyle}
                    type="number"
                    min="1"
                    step="1"
                    value={buyQuantity}
                    onChange={e => setBuyQuantity(e.target.value)}
                  />
                </label>
              </div>

              {/* SELL Order */}
              <div
                style={{
                  background: '#202433',
                  padding: '18px',
                  borderRadius: '10px',
                  border: '1px solid #d69a36',
                }}
              >
                <h3 style={{ color: '#ffc45c' }}>SELL ORDER</h3>

                <label>
                  SELL Order ID
                  <input
                    style={inputStyle}
                    value={sellOrderId}
                    onChange={e => setSellOrderId(e.target.value)}
                    placeholder="Enter SELL order ID"
                  />
                </label>

                <label>
                  SELL Price
                  <input
                    style={inputStyle}
                    type="number"
                    min="1"
                    step="1"
                    value={sellPrice}
                    onChange={e => setSellPrice(e.target.value)}
                  />
                </label>

                <label>
                  SELL Quantity
                  <input
                    style={inputStyle}
                    type="number"
                    min="1"
                    step="1"
                    value={sellQuantity}
                    onChange={e => setSellQuantity(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <button
              style={{ ...buttonStyle, marginTop: '22px' }}
              onClick={handleSingleCompare}
              disabled={loading}
            >
              {loading
                ? 'Comparing...'
                : 'Compare BUY and SELL Orders'}
            </button>
          </div>

          {/* Single Comparison Results */}
          {singleResult && (
            <>
              <div style={panelStyle}>
                <h3>Submitted Orders</h3>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '15px',
                  }}
                >
                  <div
                    style={{
                      background: '#202433',
                      padding: '15px',
                      borderRadius: '8px',
                    }}
                  >
                    <h4 style={{ color: '#55d69a' }}>BUY ORDER</h4>
                    <p>Order ID: {singleResult.orders.buy.orderId}</p>
                    <p>Price: {singleResult.orders.buy.price}</p>
                    <p>Quantity: {singleResult.orders.buy.quantity}</p>
                  </div>

                  <div
                    style={{
                      background: '#202433',
                      padding: '15px',
                      borderRadius: '8px',
                    }}
                  >
                    <h4 style={{ color: '#ffc45c' }}>SELL ORDER</h4>
                    <p>Order ID: {singleResult.orders.sell.orderId}</p>
                    <p>Price: {singleResult.orders.sell.price}</p>
                    <p>Quantity: {singleResult.orders.sell.quantity}</p>
                  </div>
                </div>
              </div>

              {/* Verification */}
              <div
                style={{
                  ...panelStyle,
                  borderColor: singleResult.resultsIdentical
                    ? '#299b68'
                    : '#d69a36',
                }}
              >
                <h3>Execution Verification</h3>

                <p>
                  Trades identical:{' '}
                  {singleResult.tradesIdentical ? 'Yes' : 'No'}
                </p>

                <p>
                  Final order books identical:{' '}
                  {singleResult.bookStateIdentical ? 'Yes' : 'No'}
                </p>

                <h3>
                  Overall result:{' '}
                  {singleResult.resultsIdentical
                    ? 'Both algorithms match'
                    : 'Results differ'}
                </h3>
              </div>

              {/* Naive Algorithm */}
              {renderMetrics('Naive Algorithm Metrics', singleResult.naive)}

              {renderOrderResults(
                'Naive Algorithm: Individual Order Results',
                singleResult.naive.results
              )}

              <div style={panelStyle}>
                <h3>Naive Algorithm Trades</h3>
                {renderTrades(singleResult.naive.trades)}
              </div>

              {/* Optimized Algorithm */}
              {renderMetrics(
                'Optimized Algorithm Metrics',
                singleResult.optimized
              )}

              {renderOrderResults(
                'Optimized Algorithm: Individual Order Results',
                singleResult.optimized.results
              )}

              <div style={panelStyle}>
                <h3>Optimized Algorithm Trades</h3>
                {renderTrades(singleResult.optimized.trades)}
              </div>

              {/* Optimized Steps */}
              <div style={panelStyle}>
                <h3>Optimized Algorithm Execution Steps</h3>

                {singleResult.optimized.steps?.length ? (
                  <ol>
                    {singleResult.optimized.steps.map(
                      (step: any, index: number) => (
                        <li
                          key={index}
                          style={{ marginBottom: '10px' }}
                        >
                          {typeof step === 'string'
                            ? step
                            : JSON.stringify(step)}
                        </li>
                      )
                    )}
                  </ol>
                ) : (
                  <p>No execution steps were returned.</p>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* Bulk Comparison */}
      {activeTab === 'bulk' && (
        <>
          <div style={panelStyle}>
            <h2>Bulk Algorithm Comparison</h2>

            <p style={{ color: '#a6adbd' }}>
              Feed the same deterministic event stream into both algorithms.
            </p>

            <label>
              Event Stream Size
              <select
                style={inputStyle}
                value={eventCount}
                onChange={e => setEventCount(Number(e.target.value))}
              >
                {[500, 1000, 2000, 5000, 10000].map(count => (
                  <option key={count} value={count}>
                    {count.toLocaleString()} events
                  </option>
                ))}
              </select>
            </label>

            <label>
              PRNG Seed
              <input
                style={inputStyle}
                type="number"
                value={seed}
                onChange={e => setSeed(Number(e.target.value))}
              />
            </label>

            <button
              style={{ ...buttonStyle, marginTop: '20px' }}
              onClick={handleBulkCompare}
              disabled={loading}
            >
              {loading ? 'Running...' : 'Run Side-by-Side Comparison'}
            </button>
          </div>

          {bulkResult && (
            <div style={panelStyle}>
              <h3>Bulk Comparison Result</h3>

              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  overflowX: 'auto',
                  color: '#c6d5ff',
                }}
              >
                {JSON.stringify(bulkResult, null, 2)}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}