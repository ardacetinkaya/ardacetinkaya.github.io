import React, { useEffect, useRef, useState } from "react";

const CONTACT_URL = "https://api.ardacetinkaya.workers.dev/contact";
// public key for Turnstile verification
const TURNSTILE_SITE_KEY = "0x4AAAAAAGkvk-7THzxhlxVk";
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let turnstileLoad;

function loadTurnstile() {
    if (window.turnstile) {
        return Promise.resolve(window.turnstile);
    }

    if (!turnstileLoad) {
        turnstileLoad = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = TURNSTILE_SCRIPT;
            script.async = true;
            script.onload = () => resolve(window.turnstile);
            script.onerror = () => {
                script.remove();
                turnstileLoad = undefined;
                reject(new Error("Could not load Turnstile"));
            };
            document.head.appendChild(script);
        });
    }

    return turnstileLoad;
}

function Contact() {
    const widgetContainer = useRef(null);
    const widget = useRef(null);
    const request = useRef(null);
    const [widgetAttempt, setWidgetAttempt] = useState(0);
    const [widgetError, setWidgetError] = useState(false);
    const [token, setToken] = useState("");
    const [sending, setSending] = useState(false);
    const [feedback, setFeedback] = useState(null);

    useEffect(() => {
        let active = true;
        loadTurnstile().then((turnstile) => {
            if (!active) return;

            const id = turnstile.render(widgetContainer.current, {
                sitekey: TURNSTILE_SITE_KEY,
                action: "contact",
                theme: "auto",
                size: "flexible",
                callback: (value) => {
                    setWidgetError(false);
                    setToken(value);
                },
                "expired-callback": () => setToken(""),
                "error-callback": () => {
                    setToken("");
                    setWidgetError(true);
                }
            });
            widget.current = { turnstile, id };
        }).catch(() => {
            if (active) setWidgetError(true);
        });

        return () => {
            active = false;
            if (widget.current) {
                widget.current.turnstile.remove(widget.current.id);
                widget.current = null;
            }
        };
    }, [widgetAttempt]);

    useEffect(() => () => request.current?.abort(), []);

    function retryVerification() {
        setToken("");
        setWidgetError(false);
        setWidgetAttempt((attempt) => attempt + 1);
    }

    async function sendMessage(event) {
        event.preventDefault();
        if (!token || request.current) return;

        const form = event.currentTarget;
        const fields = new FormData(form);
        const message = fields.get("message").trim();
        if (!message) {
            setFeedback({ error: true, text: "Enter a message before sending." });
            return;
        }

        const controller = new AbortController();
        request.current = controller;
        setSending(true);
        setFeedback(null);

        try {
            const response = await fetch(CONTACT_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sender_email: fields.get("sender_email").trim(),
                    message,
                    turnstile_token: token
                }),
                signal: controller.signal
            });

            if (response.status === 202) {
                form.reset();
                setFeedback({ error: false, text: "Thanks! Your message was sent." });
            } else {
                const messages = {
                    400: "Check your email address and keep your message plain text without links or code.",
                    403: "Verification failed. Complete the new challenge and try again.",
                    429: "Too many attempts. Wait a minute and try again."
                };
                setFeedback({
                    error: true,
                    text: messages[response.status] || "The form is temporarily unavailable. Try again or use the email address below."
                });
            }
        } catch {
            if (!controller.signal.aborted) {
                setFeedback({ error: true, text: "Couldn’t reach the contact service. Try again or use the email address below." });
            }
        } finally {
            request.current = null;
            if (!controller.signal.aborted) {
                setSending(false);
                setToken("");
                if (widget.current) widget.current.turnstile.reset(widget.current.id);
            }
        }
    }

    return (
        <div className="card">
            <div className="card-header">
                <h2 className="h6 mb-0">Contact</h2>
            </div>
            <div className="card-body">
                <form className="col-lg-8 px-0" onSubmit={sendMessage} aria-busy={sending}>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="contact-email">Your email</label>
                        <input className="form-control" id="contact-email" name="sender_email"
                            style={{ fontSize: "inherit" }} type="email" autoComplete="email" maxLength={254} required disabled={sending} />
                    </div>
                    <div className="mb-3">
                        <label className="form-label" htmlFor="contact-message">Message</label>
                        <textarea className="form-control" id="contact-message" name="message"
                            style={{ fontSize: "inherit" }} rows={5} maxLength={1500} aria-describedby="contact-message-help"
                            required disabled={sending} />
                        <small className="form-text text-muted" id="contact-message-help">
                            Up to 1,500 characters.
                        </small>
                    </div>
                    <div className="mb-3">
                        <div ref={widgetContainer} />
                        {widgetError && (
                            <div>
                                <p className="mb-2" role="alert">Couldn’t load verification.</p>
                                <button type="button" className="btn btn-link p-0" onClick={retryVerification}>
                                    Retry verification
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="d-flex justify-content-end">
                        <button className="btn btn-primary" type="submit" disabled={!token || sending}>
                            {sending ? "Sending…" : "Send message"}
                        </button>
                    </div>
                    {feedback && (
                        <p className="mt-3 mb-0" role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
                    )}
                </form>
            </div>
        </div>
    );
}

export default Contact;
