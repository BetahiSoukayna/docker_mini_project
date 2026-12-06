# Mini-Projet 3 : Déploiement de serveurs web via conteneurs Docker

**DayFlow** : planificateur de tâches quotidiennes entièrement conteneurisé.

Fonctionnalités : tâches du jour avec détails, heure, durée et priorité ; marquer exécutée ou supprimer ;
tâches en retard reportées automatiquement ; page **Rapport** (exécutées / non exécutées / en cours, par jour, par priorité) ;
**notifications** (navigateur + bandeau) pour les tâches importantes, 10 min avant l'heure puis en cas de retard.
Les notifications du navigateur fonctionnent sur `http://localhost` (contexte sécurisé).

## Architecture

```
Client -> proxy (Nginx :80)
            |-- /     -> frontend (React buildé, Nginx)
            |-- /api  -> backend (FastAPI)
                            |-> db (PostgreSQL, volume persistant)
          adminer (:8081) -> db
```

- Deux réseaux : `frontend-net` et `backend-net` (la base n'est joignable que depuis le backend et adminer, aucun port publié).
- Volume nommé `pgdata` : les données survivent à `docker compose down`.
- Healthchecks sur `db` et `backend`, démarrage ordonné avec `depends_on`.
- Build multi-stage pour le frontend (Node -> Nginx).

## Lancer

```bash
cp .env.example .env      # puis modifier le mot de passe
docker compose up -d --build
```

- Application : http://localhost
- Adminer : http://localhost:8081 (système PostgreSQL, serveur `db`, identifiants du `.env`)
- Doc API : http://localhost/api/docs ne passe pas par le proxy actuel ; utiliser `/api/tasks`, `/api/health`

## Commandes utiles

```bash
docker compose ps
docker compose logs -f backend
docker compose exec db psql -U taskuser -d tasksdb
docker stats
docker compose down            # garde les données
docker compose down -v         # supprime aussi le volume
```

## Démonstration de scalabilité

```bash
docker compose up -d --scale backend=3
docker compose restart proxy   # Nginx re-résout le DNS des réplicas
```
Recharger la page plusieurs fois : le nom du conteneur affiché change.

## Tests à documenter dans le rapport

1. Persistance : ajouter des tâches, `docker compose down`, `up`, les tâches sont toujours là.
2. Isolation : `psql -h localhost -p 5432` échoue (port non publié).
3. Scalabilité : voir ci-dessus.
4. Résilience : `docker kill <backend>` -> redémarrage automatique (`restart`).
