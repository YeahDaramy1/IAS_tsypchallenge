# Future work

Éléments à prévoir après cette première itération de navigation :

## À court terme
- Remplacer le rôle mocké par la session/auth réelle et transformer les règles de lecture seule en permissions serveur.
- Remplacer les pages placeholder par les écrans métier listés, sans ajouter de KPI hors périmètre.
- Implémenter sur `/evenements` la liste, les filtres et la déclaration manuelle d’événements.
- Clarifier les libellés métier exacts pour la traçabilité : les éléments existants sont « Réception matières premières », « Lots de production » et « Lots de produits finis ».
- Brancher `ProvenanceBadge` sur la source réelle de chaque donnée affichée (jamais de mélange visuel entre réel et simulé).

## À moyen terme
- Intégrer les mesures IoT pour `/analyse-lait` et les données de production pour les groupes Production, Opérations et Historiques.
- Définir les écrans de configuration : structure industrielle, utilisateurs/rôles, intégrations 3D/IoT/service IA, journal d’audit.
- Brancher le bouton de déconnexion sur la vraie session.
- Ajouter des tests unitaires, d’accessibilité clavier et E2E sur la navigation et les rôles.

## À long terme
- Connecter l’API NestJS (`backend/api`) et le service FastAPI (`fastapi-ai`) aux écrans d’investigation et de classement IA.
- Prévoir une gestion de thème centralisée si plusieurs applications partagent la charte.
- Documenter les conventions de rôles et de provenance pour les nouveaux écrans.
