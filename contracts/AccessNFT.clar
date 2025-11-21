(define-non-fungible-token access-pass uint)

(define-constant CONTRACT-OWNER tx-sender)
(define-constant ERR-OWNER-ONLY (err u100))
(define-constant ERR-NOT-FOUND (err u101))
(define-constant ERR-ALREADY-EXISTS (err u102))
(define-constant ERR-UNAUTHORIZED (err u103))
(define-constant ERR-INVALID-TIER (err u104))
(define-constant ERR-INVALID-EXPIRY (err u105))
(define-constant ERR-PASS-LOCKED (err u106))
(define-constant ERR-PASS-UNLOCKED (err u107))
(define-constant ERR-INVALID-SEAT (err u108))
(define-constant ERR-LIST-FULL (err u109))

(define-data-var last-pass-id uint u0)

(define-map pass-metadata
  uint
  {
    event-id: uint,
    tier: (string-ascii 32),
    seat: (optional (string-ascii 20)),
    issued-at: uint,
    expires-at: uint,
    locked: bool,
    creator: principal,
    transferable: bool
  }
)

(define-map passes-by-event
  uint
  (list 2000 uint)
)

(define-map passes-by-owner
  principal
  (list 500 uint)
)

(define-read-only (get-pass-metadata (pass-id uint))
  (map-get? pass-metadata pass-id)
)

(define-read-only (get-last-id)
  (ok (var-get last-pass-id))
)

(define-read-only (get-passes-for-event (event-id uint))
  (map-get? passes-by-event event-id)
)

(define-read-only (get-passes-for-owner (owner principal))
  (map-get? passes-by-owner owner)
)

(define-read-only (is-tier-valid (tier (string-ascii 32)))
  (or
    (is-eq tier "vip")
    (is-eq tier "premium")
    (is-eq tier "standard")
    (is-eq tier "early-bird")
    (is-eq tier "backstage")
  )
)

(define-read-only (is-pass-valid (pass-id uint))
  (match (map-get? pass-metadata pass-id)
    data
      (and
        (not (get locked data))
        (>= (get expires-at data) block-height)
        (get transferable data)
      )
    false
  )
)

(define-private (append-pass-to-list (pass-id uint) (current (list 2000 uint)))
  (unwrap!
    (as-max-len? (append current pass-id) u2000)
    (err ERR-LIST-FULL)
  )
)

(define-private (append-owner-pass (pass-id uint) (current (list 500 uint)))
  (unwrap!
    (as-max-len? (append current pass-id) u500)
    (err ERR-LIST-FULL)
  )
)

(define-public (mint-pass
    (event-id uint)
    (recipient principal)
    (tier (string-ascii 32))
    (seat (optional (string-ascii 20)))
    (expires-at uint)
    (transferable bool))
  (let ((new-id (+ (var-get last-pass-id) u1)))
    (asserts! (is-eq tx-sender CONTRACT-OWNER) ERR-OWNER-ONLY)
    (asserts! (is-tier-valid tier) ERR-INVALID-TIER)
    (asserts! (> expires-at block-height) ERR-INVALID-EXPIRY)
    (try! (nft-mint? access-pass new-id recipient))
    (map-set pass-metadata new-id
      {
        event-id: event-id,
        tier: tier,
        seat: seat,
        issued-at: block-height,
        expires-at: expires-at,
        locked: false,
        creator: tx-sender,
        transferable: transferable
      }
    )
    (map-set passes-by-event event-id
      (append-pass-to-list new-id (default-to (list ) (map-get? passes-by-event event-id)))
    )
    (map-set passes-by-owner recipient
      (append-owner-pass new-id (default-to (list ) (map-get? passes-by-owner recipient)))
    )
    (var-set last-pass-id new-id)
    (ok new-id)
  )
)

(define-public (transfer-pass (pass-id uint) (recipient principal))
  (let ((metadata (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND)))
    (let ((owner (unwrap! (nft-get-owner? access-pass pass-id) ERR-NOT-FOUND)))
      (asserts! (is-eq tx-sender owner) ERR-UNAUTHORIZED)
      (asserts! (not (get locked metadata)) ERR-PASS-LOCKED)
      (asserts! (get transferable metadata) ERR-UNAUTHORIZED)
      (try! (nft-transfer? access-pass pass-id tx-sender recipient))
      (map-set passes-by-owner tx-sender
        (filter (lambda (id) (not (is-eq id pass-id))) (default-to (list ) (map-get? passes-by-owner tx-sender)))
      )
      (map-set passes-by-owner recipient
        (append-owner-pass pass-id (default-to (list ) (map-get? passes-by-owner recipient)))
      )
      (ok true)
    )
  )
)

(define-public (lock-pass (pass-id uint))
  (let ((metadata (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND)))
    (asserts! (is-eq tx-sender CONTRACT-OWNER) ERR-OWNER-ONLY)
    (map-set pass-metadata pass-id (merge metadata { locked: true }))
    (ok true)
  )
)

(define-public (unlock-pass (pass-id uint))
  (let ((metadata (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND)))
    (asserts! (is-eq tx-sender CONTRACT-OWNER) ERR-OWNER-ONLY)
    (asserts! (get locked metadata) ERR-PASS-UNLOCKED)
    (map-set pass-metadata pass-id (merge metadata { locked: false }))
    (ok true)
  )
)

(define-public (set-transferable (pass-id uint) (allowed bool))
  (let ((metadata (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND)))
    (asserts! (is-eq tx-sender CONTRACT-OWNER) ERR-OWNER-ONLY)
    (map-set pass-metadata pass-id (merge metadata { transferable: allowed }))
    (ok true)
  )
)

(define-public (burn-pass (pass-id uint))
  (let ((owner (unwrap! (nft-get-owner? access-pass pass-id) ERR-NOT-FOUND)))
    (asserts! (is-eq tx-sender owner) ERR-UNAUTHORIZED)
    (asserts! (not (get locked (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND))) ERR-PASS-LOCKED)
    (try! (nft-burn? access-pass pass-id tx-sender))
    (map-delete pass-metadata pass-id)
    (ok true)
  )
)

(define-public (update-expiry (pass-id uint) (new-expiry uint))
  (let ((metadata (unwrap! (get-pass-metadata pass-id) ERR-NOT-FOUND)))
    (asserts! (is-eq tx-sender CONTRACT-OWNER) ERR-OWNER-ONLY)
    (asserts! (> new-expiry block-height) ERR-INVALID-EXPIRY)
    (map-set pass-metadata pass-id (merge metadata { expires-at: new-expiry }))
    (ok true)
  )
)