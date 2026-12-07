**Mini-Projet 3 : Déploiement de serveurs web via conteneurs Docker**
ENIAD, Université Mohammed Premier, Oujda
 
**Groupe :** Soukayna Betahi, Souhaila Belaid, Oualid Boutayeb
 
---
 
## Présentation
 
**DayFlow** est un planificateur de tâches quotidiennes, entièrement conteneurisé avec Docker et Docker Compose. Il sert de cas concret pour répondre à la problématique du projet : *comment déployer plusieurs services web (interface, API, base de données, serveur web) de manière isolée, portable et reproductible ?*
 
### Fonctionnalités
 
- **Tâches du jour** : titre, détails, heure, durée et priorité (faible, normale, importante). Une tâche se marque comme exécutée ou se supprime. Les tâches non faites des jours passés apparaissent en retard.
- **Rapport** : tâches exécutées, non exécutées et en cours sur 7 ou 30 jours, taux de réussite, répartition par jour et par priorité.
- **Notifications** : pour les tâches importantes, 10 minutes avant l'heure prévue puis en cas de retard (notification du navigateur et bandeau dans la page).
- **Comptes utilisateurs** : inscription et connexion ; chaque utilisateur ne voit que ses propres tâches.
 
## Architecture
 
```
Navigateur --> proxy (Nginx, port 80)
                 |-- /     --> frontend (React compilé, servi par Nginx)
                 |-- /api  --> backend (FastAPI)
                                 |--> db (PostgreSQL 16, volume pgdata)
               adminer (port 8081) --> db
```
 
| Service | Image | Rôle | Port publié |
|---|---|---|---|
| `proxy` | `dayflow-proxy` (Nginx 1.27) | Point d'entrée, routage de `/` et `/api` | 80 |
| `frontend` | `dayflow-frontend` (build multi-stage) | Interface React servie par Nginx | aucun |
| `backend` | `dayflow-backend` (Python 3.12) | API FastAPI, authentification JWT | aucun |
| `db` | `postgres:16-alpine` | Base de données avec volume persistant | aucun |
| `adminer` | `adminer:4` | Administration de la base de données | 8081 |
 
**Réseaux Docker :** `frontend-net` (proxy, frontend) et `backend-net` (proxy, backend, base de données, Adminer). La base de données ne publie aucun port : elle n'est pas accessible depuis l'extérieur.
 
### Choix techniques
 
- Build multi-stage du frontend (Node pour compiler, Nginx pour servir) : image finale légère.
- Volume nommé `pgdata` : les données survivent à `docker compose down`.
- Healthchecks (`pg_isready`, `/api/health`) et `depends_on` : le backend démarre quand la base est prête.
- `restart: unless-stopped` : redémarrage automatique des conteneurs.
- Mots de passe hachés avec **bcrypt**, sessions par **JWT** (7 jours), données filtrées par utilisateur.
- Configuration par variables d'environnement (`.env`, exclu de Git).
 
## Technologies
 
Docker, Docker Compose, Nginx, React 18 + Vite, Python 3.12, FastAPI, PostgreSQL 16, Adminer, bcrypt, PyJWT.
 
## Prérequis
 
- **Docker Desktop** (Windows ou macOS) ou **Docker Engine + Docker Compose** (Linux).
  - Sous Windows, Docker Desktop utilise WSL 2 ; la virtualisation doit être activée dans le BIOS si Docker le demande.
- **Git**.
- Les ports **80** et **8081** doivent être libres.
 
Vérification :
 
```bash
docker --version
docker compose version
```
 
## Installation et exécution
 
### 1. Récupérer le projet
 
```bash
git clone <URL-du-dépôt>
cd <dossier-du-projet>
```
 
### 2. Créer le fichier `.env`
 
```bash
cp .env.example .env          # Windows PowerShell : Copy-Item .env.example .env
```
 
Ouvrir `.env` et modifier au minimum :
 
| Variable | Rôle |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base de données (changer le mot de passe) |
| `JWT_SECRET` | Secret de signature des jetons (longue chaîne aléatoire) |
| `DOCKERHUB_USER` | Nom d'utilisateur Docker Hub (laisser `local` pour un usage local) |
 
Générer un secret JWT :
 
```bash
python -c "import secrets;print(secrets.token_hex(32))"
```
 
### 3. Lancer l'application
 
```bash
docker compose up -d --build
```
 
Le premier lancement télécharge les images et compile le frontend (quelques minutes). Vérifier que les 5 services sont en cours d'exécution :
 
```bash
docker compose ps
```
 
### 4. Utiliser l'application
 
| Service | Adresse |
|---|---|
| Application DayFlow | http://localhost |
| Adminer (base de données) | http://localhost:8081 |
 
1. Ouvrir http://localhost, cliquer sur **S'inscrire** et créer un compte.
2. Ajouter des tâches, les cocher, consulter la page **Rapport**.
3. Cliquer sur **Activer les notifications** pour recevoir les rappels des tâches importantes (fonctionne sur `http://localhost`).
 
Connexion à Adminer : système **PostgreSQL**, serveur `db`, et l'utilisateur, le mot de passe et la base définis dans `.env`.
 
### 5. Arrêter l'application
 
```bash
docker compose down        # arrête et supprime les conteneurs, conserve les données
docker compose down -v     # supprime aussi le volume (efface la base de données)
```
 
## Commandes utiles
 
```bash
docker compose logs -f backend     # logs du backend
docker compose logs -f frontend    # logs du frontend
docker compose exec db psql -U <POSTGRES_USER> -d <POSTGRES_DB>
docker stats                       # consommation des conteneurs
```
 
## Tests de validation
 
| Scénario | Commandes | Comportement attendu |
|---|---|---|
| Persistance | `docker compose down` puis `docker compose up -d` | Comptes et tâches toujours présents |
| Isolation | `docker compose ps` | La base n'a aucun port publié |
| Scalabilité | `docker compose up -d --scale backend=3` puis `docker compose restart proxy` | Le nom du conteneur affiché en bas de page change selon les rechargements |
| Résilience | `docker kill <conteneur backend>` puis `docker compose ps` | Le conteneur redémarre automatiquement |
| Séparation des utilisateurs | Créer deux comptes (second compte en navigation privée) | Chaque utilisateur ne voit que ses tâches |
 
## Publication sur Docker Hub
 
Les images `dayflow-proxy`, `dayflow-frontend` et `dayflow-backend` sont publiables sur Docker Hub.
 
```bash
docker login
# renseigner DOCKERHUB_USER=<votre-utilisateur> dans .env
docker compose build
docker compose push
```
 
Version numérotée (facultatif), sous PowerShell :
 
```powershell
$env:TAG="1.0.0"; docker compose build; docker compose push
```
 
### Déploiement depuis Docker Hub (sans le code source)
 
Sur n'importe quelle machine disposant de Docker, il suffit de `docker-compose.prod.yml` et d'un fichier `.env` (avec `DOCKERHUB_USER`, `POSTGRES_*` et `JWT_SECRET`) :
 
```bash
docker compose -f docker-compose.prod.yml up -d
```
 
## Structure du projet
 
```
.
├── docker-compose.yml          # build local + publication des images
├── docker-compose.prod.yml     # déploiement depuis Docker Hub (sans build)
├── .env.example                # modèle de configuration
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── main.py                 # API FastAPI (auth, tâches, statistiques)
├── frontend/
│   ├── Dockerfile              # build multi-stage (Node -> Nginx)
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── main.jsx, App.jsx, api.js, notify.js, styles.css
│       └── pages/ (Login.jsx, Tasks.jsx, Report.jsx)
└── proxy/
    ├── Dockerfile
    └── nginx.conf              # routage / et /api
```
 
## API (via le proxy, préfixe `/api`)
 
| Méthode | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Créer un compte |
| POST | `/api/auth/login` | Se connecter (renvoie un jeton JWT) |
| GET | `/api/auth/me` | Utilisateur connecté |
| GET | `/api/tasks?date=AAAA-MM-JJ` | Tâches d'un jour |
| GET | `/api/tasks/pending?upto=AAAA-MM-JJ` | Tâches non exécutées jusqu'à une date |
| POST | `/api/tasks` | Créer une tâche |
| PUT | `/api/tasks/{id}/toggle` | Marquer exécutée / non exécutée |
| DELETE | `/api/tasks/{id}` | Supprimer une tâche |
| GET | `/api/stats?today=AAAA-MM-JJ&days=7` | Données du rapport |
| GET | `/api/health` | Contrôle de santé |
 
Toutes les routes de tâches et de statistiques exigent l'en-tête `Authorization: Bearer <jeton>`.
 
## Dépannage
 
| Problème | Solution |
|---|---|
| `JWT_SECRET manquant dans .env` | Ajouter `JWT_SECRET=...` dans le fichier `.env` |
| `port is already allocated` (port 80) | Dans `docker-compose.yml`, remplacer `"80:80"` par `"8080:80"` puis ouvrir http://localhost:8080 |
| Docker ne démarre pas sous Windows | Lancer `wsl --install` dans PowerShell (administrateur), redémarrer, activer la virtualisation dans le BIOS si nécessaire |
| Le mot de passe de la base modifié dans `.env` n'est pas pris en compte | Il n'est appliqué qu'à la création de la base : `docker compose down -v` puis `docker compose up -d` (efface les données) |
| La page est vide ou une erreur apparaît | Consulter `docker compose logs backend` et `docker compose logs frontend` |
| Pas de notifications | Autoriser les notifications dans le navigateur et utiliser `http://localhost` |
 
## Limites et perspectives
 
- HTTPS (certificat TLS) et limitation des tentatives de connexion.
- Pipeline CI/CD (GitHub Actions) pour construire et publier les images automatiquement.
- Notifications push envoyées depuis le serveur.
- Modification d'une tâche existante.
- Adminer est destiné au développement : à retirer ou protéger en production.
- Évolution vers Kubernetes pour la haute disponibilité.
 
## Auteurs
 
- Soukayna Betahi
- Souhaila Belaid
- Oualid Boutayeb
 
